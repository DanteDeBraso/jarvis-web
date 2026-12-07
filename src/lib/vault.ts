// The decrypted settings vault: a map of string entries, as the Android app's Config and VaultSnapshot.
//
// Entries:
//   "model"       Realtime model id; absent means DEFAULT_MODEL.
//   "openai"      OpenAI API key.
//   "host.<id>"   JSON {"id","name","url","write","token","mcp"}: a T3 Code machine. `token` sends
//                 messages to threads (empty when read-only), `mcp` is the tools token.
//   "plugin.<id>" JSON {"id","name","description","url","token"}: a webhook plugin.
// Entries this client does not edit are kept exactly as they are, byte for byte.

import { t3Address, t3Origin, type MachineLine } from "./machine.ts";

export type Snapshot = ReadonlyMap<string, string>;

export const EMPTY: Snapshot = new Map();
export const DEFAULT_MODEL = "gpt-realtime-2.1-mini";
/** The models the Android app offers, the default first. */
export const REALTIME_MODELS = [DEFAULT_MODEL, "gpt-realtime-2.1", "gpt-realtime-mini", "gpt-realtime"] as const;
const MODEL = /^[a-zA-Z0-9_.-]{1,100}$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export class VaultContentError extends Error {
  override name = "VaultContentError";
}

/** `{"version":1,"entries":{...}}` with the keys sorted, like Config.encodeSnapshot. */
export function encodeSnapshot(snapshot: Snapshot): string {
  const keys = [...snapshot.keys()].sort();
  const body = keys.map((key) => JSON.stringify(key) + ":" + JSON.stringify(snapshot.get(key))).join(",");
  return `{"version":1,"entries":{${body}}}`;
}

export function decodeSnapshot(raw: string): Snapshot {
  if (raw === "") return EMPTY;
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new VaultContentError("Invalid vault JSON");
  }
  if (!isObject(body) || body.version !== 1) throw new VaultContentError("Unsupported vault version");
  const values = body.entries;
  if (!isObject(values)) throw new VaultContentError("Invalid vault entries");
  const entries = new Map<string, string>();
  for (const [key, value] of Object.entries(values)) {
    if (typeof value !== "string") throw new VaultContentError("Invalid vault entry");
    entries.set(key, value);
  }
  return entries;
}

/**
 * Three-way merge, as VaultSnapshot.merge: for every key, the local value wins where it differs
 * from the base the edit started from; elsewhere the remote value stands. A missing value is a deletion.
 */
export function merge(base: Snapshot, local: Snapshot, remote: Snapshot): Snapshot {
  const keys = new Set([...base.keys(), ...local.keys(), ...remote.keys()]);
  const combined = new Map<string, string>();
  for (const key of keys) {
    const before = base.get(key);
    const edited = local.get(key);
    const value = before === edited ? remote.get(key) : edited;
    if (value !== undefined) combined.set(key, value);
  }
  return combined;
}

export function sameSnapshot(left: Snapshot, right: Snapshot): boolean {
  if (left.size !== right.size) return false;
  for (const [key, value] of left) if (right.get(key) !== value) return false;
  return true;
}

// Settings read from a snapshot.

export interface Host {
  id: string;
  name: string;
  url: string;
  /** Whether it has a send token and can receive messages. */
  write: boolean;
  sendToken: string;
  toolsToken: string;
  /** Whether it has the tools token the gateway needs. */
  tools: boolean;
}

export interface Plugin {
  id: string;
  name: string;
  description: string;
  url: string;
  token: string;
}

export function model(snapshot: Snapshot): string {
  return snapshot.get("model") ?? DEFAULT_MODEL;
}

export function openAiKey(snapshot: Snapshot): string {
  return snapshot.get("openai") ?? "";
}

/** The machines, in key order like the Android app stores them. Entries that do not parse are skipped. */
export function hosts(snapshot: Snapshot): Host[] {
  const result: Host[] = [];
  for (const key of [...snapshot.keys()].sort()) {
    if (!key.startsWith("host.")) continue;
    const row = parseRow(snapshot.get(key)!);
    if (!row) continue;
    const { id, name, url, write, token } = row;
    const mcp = typeof row.mcp === "string" ? row.mcp : "";
    if (typeof id !== "string" || !UUID.test(id) || key !== "host." + id) continue;
    if (typeof name !== "string" || typeof url !== "string" || typeof write !== "boolean" || typeof token !== "string") continue;
    if (!isT3Origin(url)) continue;
    result.push({ id, name, url, write, sendToken: token, toolsToken: mcp, tools: mcp !== "" });
  }
  return result;
}

export function plugins(snapshot: Snapshot): Plugin[] {
  const result: Plugin[] = [];
  for (const key of [...snapshot.keys()].sort()) {
    if (!key.startsWith("plugin.")) continue;
    const row = parseRow(snapshot.get(key)!);
    if (!row) continue;
    const { id, name, description, url, token } = row;
    if (typeof id !== "string" || !UUID.test(id) || key !== "plugin." + id) continue;
    if (typeof name !== "string" || typeof description !== "string" || typeof token !== "string") continue;
    if (typeof url !== "string" || !isHttps(url)) continue;
    result.push({ id, name, description, url, token });
  }
  return result;
}

// Edits. Each returns a new snapshot and leaves every other entry untouched.

/** Sets the OpenAI settings as the app's Save does: the model always, the key only when one was typed. */
export function withOpenAi(snapshot: Snapshot, selectedModel: string, key: string): Snapshot {
  if (!MODEL.test(selectedModel)) throw new VaultContentError("Invalid model");
  const next = new Map(snapshot);
  if (selectedModel === DEFAULT_MODEL) next.delete("model");
  else next.set("model", selectedModel);
  if (key.trim() !== "") next.set("openai", key.trim());
  return next;
}

export function withoutOpenAiKey(snapshot: Snapshot): Snapshot {
  const next = new Map(snapshot);
  next.delete("openai");
  return next;
}

/**
 * Adds a machine, or replaces the one with the same address (Config.addMachine). The entry is
 * written as the app's snapshot writes it.
 */
export function withMachine(snapshot: Snapshot, name: string, line: MachineLine, newId: () => string = () => crypto.randomUUID()): Snapshot {
  const prior = hosts(snapshot).find((host) => host.url === line.url);
  const id = prior ? prior.id : newId();
  const next = new Map(snapshot);
  next.set("host." + id, machineEntry(id, name, line));
  return next;
}

export function machineEntry(id: string, name: string, line: MachineLine): string {
  return JSON.stringify({ id, name, url: line.url, write: line.sendToken !== "", token: line.sendToken, mcp: line.toolsToken });
}

export function withoutMachine(snapshot: Snapshot, id: string): Snapshot {
  const next = new Map(snapshot);
  next.delete("host." + id);
  return next;
}

function parseRow(raw: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(raw);
    return isObject(value) ? value : null;
  } catch {
    return null;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isT3Origin(url: string): boolean {
  try {
    return t3Origin(t3Address(url)) === url;
  } catch {
    return false;
  }
}

function isHttps(input: string): boolean {
  try {
    const url = new URL(input.trim());
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}
