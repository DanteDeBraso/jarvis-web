// Key derivation and the settings vault envelope, byte for byte as the Android app's VaultCrypto.
//
// root     = PBKDF2-HMAC-SHA256(password, "jarvis-password-v1:" + email, 600 000 rounds, 32 bytes)
// proof    = base64url(HMAC-SHA256(root, "jarvis-login-proof-v1:" + credential origin))
// vaultKey = HMAC-SHA256(root, "jarvis-vault-key-v1")
// envelope = base64url(0x01 | 12-byte nonce | AES-256-GCM ciphertext and 16-byte tag),
//            with "jarvis-vault-v1:" + account id as additional data.

import { decode, encode } from "./base64url.ts";

const ITERATIONS = 600_000;
const NONCE_SIZE = 12;
const VERSION = 1;
const utf8 = new TextEncoder();

export interface RawCredentials {
  /** What the server checks; it never sees the password or the vault key. */
  proof: string;
  vaultKey: Uint8Array<ArrayBuffer>;
}

export interface Credentials {
  proof: string;
  /** A non-extractable AES-GCM key that lives only in this page's memory. */
  vaultKey: CryptoKey;
}

export async function deriveRaw(origin: string, email: string, password: string): Promise<RawCredentials> {
  const subtle = crypto.subtle;
  const secret = await subtle.importKey("raw", utf8.encode(password), "PBKDF2", false, ["deriveBits"]);
  const root = new Uint8Array(
    await subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt: utf8.encode("jarvis-password-v1:" + email), iterations: ITERATIONS },
      secret,
      256,
    ),
  );
  try {
    const mac = await subtle.importKey("raw", root, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const proof = new Uint8Array(await subtle.sign("HMAC", mac, utf8.encode("jarvis-login-proof-v1:" + origin)));
    const vaultKey = new Uint8Array(await subtle.sign("HMAC", mac, utf8.encode("jarvis-vault-key-v1")));
    return { proof: encode(proof), vaultKey };
  } finally {
    root.fill(0);
  }
}

export async function derive(origin: string, email: string, password: string): Promise<Credentials> {
  const raw = await deriveRaw(origin, email, password);
  try {
    return { proof: raw.proof, vaultKey: await importVaultKey(raw.vaultKey) };
  } finally {
    raw.vaultKey.fill(0);
  }
}

export function importVaultKey(bytes: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", bytes, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

function additionalData(accountId: string): Uint8Array<ArrayBuffer> {
  return utf8.encode("jarvis-vault-v1:" + accountId);
}

export async function seal(key: CryptoKey, accountId: string, data: string): Promise<string> {
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_SIZE));
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: nonce, additionalData: additionalData(accountId), tagLength: 128 },
      key,
      utf8.encode(data),
    ),
  );
  const envelope = new Uint8Array(1 + NONCE_SIZE + encrypted.length);
  envelope[0] = VERSION;
  envelope.set(nonce, 1);
  envelope.set(encrypted, 1 + NONCE_SIZE);
  return encode(envelope);
}

export class VaultFormatError extends Error {
  override name = "VaultFormatError";
}

export async function open(key: CryptoKey, accountId: string, envelope: string): Promise<string> {
  let raw: Uint8Array<ArrayBuffer>;
  try {
    raw = decode(envelope);
  } catch {
    throw new VaultFormatError("Invalid vault format");
  }
  if (raw.length < 1 + NONCE_SIZE + 16 || raw[0] !== VERSION) throw new VaultFormatError("Invalid vault format");
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: raw.slice(1, 1 + NONCE_SIZE), additionalData: additionalData(accountId), tagLength: 128 },
    key,
    raw.slice(1 + NONCE_SIZE),
  );
  return new TextDecoder().decode(plaintext);
}
