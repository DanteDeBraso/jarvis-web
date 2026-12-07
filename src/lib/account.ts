// Signing in and keeping the decrypted vault in memory (the parts of the app's CloudManager a browser needs).
// Nothing here is written to storage: a reload means signing in again.

import { CloudClient, type Connection, type Remote } from "./cloud.ts";
import { derive, open, seal } from "./crypto.ts";
import { UserError } from "./errors.ts";
import { EMPTY, decodeSnapshot, encodeSnapshot, merge, sameSnapshot, type Snapshot } from "./vault.ts";

export interface Session {
  connection: Connection;
  accountId: string;
  email: string;
  token: string;
  expiresAt: number;
  vaultKey: CryptoKey;
}

const EMAIL = /^[!-~]+@[A-Za-z0-9.-]+\.[A-Za-z0-9-]+$/;

/** Normalizes the email as the app does before it derives anything from it. */
export function normalizeEmail(input: string): string {
  const email = input.replace(/^[\x00-\x20]+|[\x00-\x20]+$/g, "").toLowerCase();
  if (email.length > 254 || !EMAIL.test(email)) throw new UserError("cloud_enter_email");
  return email;
}

export async function authenticate(
  client: CloudClient,
  connection: Connection,
  emailInput: string,
  password: string,
  invite: string,
  register: boolean,
): Promise<Session> {
  const email = normalizeEmail(emailInput);
  if (password.length < 12 || password.length > 256) throw new UserError("cloud_password_length");
  const credentials = await derive(connection.credentialOrigin, email, password);
  const identity = await client.login(email, credentials.proof, invite.trim(), register);
  return { connection, ...identity, vaultKey: credentials.vaultKey };
}

/** The account's vault: the last revision this page saw, decrypted, and the client to change it with. */
export class Vault {
  private readonly client: CloudClient;
  private readonly session: Session;
  private remote: Remote;
  private base: Snapshot;

  private constructor(client: CloudClient, session: Session, remote: Remote, base: Snapshot) {
    this.client = client;
    this.session = session;
    this.remote = remote;
    this.base = base;
  }

  static async load(client: CloudClient, session: Session): Promise<Vault> {
    const remote = await client.getVault(session.token);
    return new Vault(client, session, remote, await decrypt(session, remote));
  }

  get snapshot(): Snapshot {
    return this.base;
  }

  get revision(): number {
    return this.remote.revision;
  }

  /** Reads the latest revision, such as one the phone saved since. */
  async refresh(): Promise<Snapshot> {
    const remote = await this.client.getVault(this.session.token);
    if (remote.revision !== this.remote.revision || remote.blob !== this.remote.blob) {
      this.base = await decrypt(this.session, remote);
      this.remote = remote;
    }
    return this.base;
  }

  /**
   * Saves an edit of the snapshot. When another device saved first, the server answers 409 with its
   * revision; the edit is then merged into that one as VaultSnapshot.merge does and saved again.
   */
  async save(edit: (snapshot: Snapshot) => Snapshot): Promise<Snapshot> {
    const base = this.base;
    const local = edit(base);
    let remote = this.remote;
    let cloud = base;
    for (let attempt = 0; attempt < 3; attempt++) {
      const merged = merge(base, local, cloud);
      if (sameSnapshot(merged, cloud)) {
        this.accept(remote, cloud);
        return cloud;
      }
      const blob = await seal(this.session.vaultKey, this.session.accountId, encodeSnapshot(merged));
      const result = await this.client.putVault(this.session.token, remote.revision, blob);
      remote = result.value;
      if (!result.saved) {
        cloud = await decrypt(this.session, remote);
        continue;
      }
      if (remote.blob !== blob) throw new UserError("cloud_revision_unconfirmed");
      this.accept(remote, merged);
      return merged;
    }
    this.accept(remote, cloud);
    throw new UserError("cloud_sync_conflict");
  }

  private accept(remote: Remote, snapshot: Snapshot): void {
    this.remote = remote;
    this.base = snapshot;
  }
}

async function decrypt(session: Session, remote: Remote): Promise<Snapshot> {
  if (remote.revision === 0) return EMPTY;
  return decodeSnapshot(await open(session.vaultKey, session.accountId, remote.blob));
}
