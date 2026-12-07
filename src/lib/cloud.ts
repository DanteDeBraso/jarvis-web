// Jarvis Cloud HTTP API, as the Android app's CloudClient uses it.

import { CloudError, UserError } from "./errors.ts";

export const MAX_BLOB = 256 * 1024;
const TIMEOUT_MS = 15_000;
/** A tool search can take longer than an ordinary request. */
const TOOLS_TIMEOUT_MS = 37_000;
const ACCOUNT_ID = /^[A-Za-z0-9_-]{24}$/;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export type Registration = "open" | "invite" | "closed" | "unknown";

export interface Connection {
  /** The server's address, as an origin with a trailing slash: `https://jarvis.example.com/`. */
  origin: string;
  /** The origin the login proof is bound to. It differs from `origin` only for a moved server. */
  credentialOrigin: string;
  registration: Registration;
}

export interface Identity {
  accountId: string;
  email: string;
  token: string;
  expiresAt: number;
}

export interface Remote {
  revision: number;
  /** The sealed vault, or an empty string at revision 0. */
  blob: string;
}

export interface Update {
  saved: boolean;
  value: Remote;
}

export type Fetch = typeof fetch;

export function registrationAllowed(registration: Registration): boolean {
  return registration !== "closed";
}

export function inviteRequired(registration: Registration): boolean {
  return registration !== "open";
}

/**
 * Normalizes a server address to an origin. HTTPS is required, as in the app; plain HTTP is
 * accepted only for this computer, for local development.
 */
export function normalizeOrigin(address: string): string {
  const text = address.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : "https://" + text);
  } catch {
    throw new UserError("https_invalid");
  }
  const loopback = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
  if (!(url.protocol === "https:" || (url.protocol === "http:" && loopback)) || url.username || url.password) {
    throw new UserError("https_invalid");
  }
  // A query or fragment, even an empty one, is refused like a path.
  if (url.pathname !== "/" || /[?#]/.test(text)) {
    throw new UserError("cloud_origin_required");
  }
  return url.origin + "/";
}

export class CloudClient {
  readonly origin: string;
  private readonly fetcher: Fetch;

  constructor(address: string, fetcher: Fetch = (input, init) => fetch(input, init)) {
    this.origin = normalizeOrigin(address);
    this.fetcher = fetcher;
  }

  /** Checks the server and the origin the login proof is bound to (CloudClient.connection). */
  async connection(): Promise<Connection> {
    const data = await this.describe();
    if (data) {
      const server = this.origin;
      const credentialOrigin = data.credential_origin == null ? server : normalizeOrigin(String(data.credential_origin));
      if (credentialOrigin !== server) {
        // A moved server names its old origin. The old one has to confirm it, or a server could
        // claim another one's origin and collect proofs that work there.
        let legacy: Record<string, unknown> | null = null;
        try {
          legacy = await new CloudClient(credentialOrigin, this.fetcher).describe();
        } catch {
          legacy = null;
        }
        if (
          !legacy ||
          legacy.public_origin == null ||
          legacy.credential_origin == null ||
          server !== normalizeOrigin(String(legacy.public_origin)) ||
          credentialOrigin !== normalizeOrigin(String(legacy.credential_origin))
        ) {
          throw new UserError("cloud_wrong_server");
        }
      }
      const registration = typeof data.registration === "string" ? data.registration : "unknown";
      return {
        origin: server,
        credentialOrigin,
        registration: (["open", "invite", "closed"].includes(registration) ? registration : "unknown") as Registration,
      };
    }
    // A server from before /v1/connection answers its health check with an empty 200.
    const response = await this.request("healthz", { method: "GET" });
    const body = await response.text();
    if (!response.ok || body.length > 0) throw new UserError("cloud_wrong_server");
    return { origin: this.origin, credentialOrigin: this.origin, registration: "unknown" };
  }

  private async describe(): Promise<Record<string, unknown> | null> {
    const response = await this.request("v1/connection", { method: "GET" });
    if (response.status === 404) return null;
    if (!response.ok) throw await failure(response);
    const data = await read(response);
    if (data.service !== "jarvis-cloud") throw new UserError("cloud_wrong_server");
    return data;
  }

  async login(email: string, proof: string, invite: string, register: boolean): Promise<Identity> {
    const body: Record<string, string> = { email, proof };
    if (register && invite.trim() !== "") body.invite = invite;
    const result = await this.post(register ? "v1/auth/register" : "v1/auth/login", "", body);
    const accountId = result.account_id;
    const token = result.token;
    const expiresAt = result.expires_at;
    if (
      typeof accountId !== "string" ||
      !ACCOUNT_ID.test(accountId) ||
      typeof token !== "string" ||
      !TOKEN.test(token) ||
      result.email !== email ||
      typeof expiresAt !== "number"
    ) {
      throw new UserError("cloud_invalid_session");
    }
    return { accountId, email, token, expiresAt };
  }

  async getVault(token: string): Promise<Remote> {
    const response = await this.request("v1/vault", { method: "GET" }, token);
    if (!response.ok) throw await failure(response);
    return remote(await read(response));
  }

  async putVault(token: string, revision: number, blob: string): Promise<Update> {
    if (blob.length > MAX_BLOB) throw new UserError("cloud_vault_too_large");
    const response = await this.request(
      "v1/vault",
      { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ revision, blob }) },
      token,
    );
    const saved = response.status === 200;
    if (!saved && response.status !== 409) throw await failure(response);
    return { saved, value: remote(await read(response)) };
  }

  /** The tool gateway. Every request carries the machines' credentials it needs (ToolGateway). */
  async tools(token: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
    try {
      const response = await this.request(
        "v1/tools",
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
        token,
        TOOLS_TIMEOUT_MS,
      );
      if (!response.ok) throw await failure(response);
      return await read(response);
    } catch (error) {
      // An approved action may have run even though its reply was lost.
      if (body.action === "approve" && !(error instanceof CloudError) && !(error instanceof UserError)) {
        throw new UserError("tools_outcome_uncertain");
      }
      throw error;
    }
  }

  async logout(token: string): Promise<void> {
    const response = await this.request("v1/auth/logout", { method: "POST" }, token);
    if (!response.ok && response.status !== 401) throw await failure(response);
  }

  private async post(path: string, token: string, body: unknown): Promise<Record<string, unknown>> {
    const response = await this.request(
      path,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
      token,
    );
    if (!response.ok) throw await failure(response);
    return read(response);
  }

  private async request(path: string, init: RequestInit, token = "", timeout = TIMEOUT_MS): Promise<Response> {
    const headers = new Headers(init.headers);
    if (token) headers.set("Authorization", "Bearer " + token);
    return this.fetcher(new URL(path, this.origin).href, {
      ...init,
      headers,
      redirect: "error",
      cache: "no-store",
      credentials: "omit",
      signal: AbortSignal.timeout(timeout),
    });
  }
}

function remote(result: Record<string, unknown>): Remote {
  const revision = result.revision;
  const blob = result.blob == null ? "" : result.blob;
  if (
    typeof revision !== "number" ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    typeof blob !== "string" ||
    (revision === 0) !== (blob === "") ||
    blob.length > MAX_BLOB
  ) {
    throw new UserError("cloud_invalid_revision");
  }
  return { revision, blob };
}

async function read(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text();
  if (text.length > MAX_BLOB + 1024) throw new UserError("cloud_response_too_large");
  const value: unknown = JSON.parse(text);
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new SyntaxError("Expected a JSON object");
  return value as Record<string, unknown>;
}

async function failure(response: Response): Promise<CloudError> {
  let code = "";
  try {
    const data = await read(response);
    if (typeof data.error === "string") code = data.error;
  } catch {
    // The status alone says enough.
  }
  return new CloudError(response.status, code);
}
