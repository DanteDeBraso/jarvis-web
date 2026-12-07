import { describe, expect, it } from "vitest";
import { decode, encode } from "../src/lib/base64url.ts";
import { deriveRaw, importVaultKey, open, seal } from "../src/lib/crypto.ts";

// Produced by the Android app's VaultCrypto.java (derive, seal), compiled unchanged and run on a JVM.
const VECTORS = [
  {
    origin: "https://jarvis.example.com/",
    email: "alice@example.com",
    password: "Пароль с пробелами",
    proof: "AcYFzhEX4gwn8Ypd09M7rBJu575NqTPeD9-J_Nm7cwM",
    vaultKey: "fNaPph9NdavtxNa1hzS7C6Oi0ICNzgT3_KkO3n_aRII",
    sealed:
      "AW0CFZqe1yYlXLe4TIMPJ4J4ShS-KD7QFfRhScPotXaqNvC1JtsNMIJ0awjzFyegu_kihLJqWXwm7xhPqz3v1QDh9eCXXoA_kf3eVKliwuuhD-A6DmgGTvZlzO5d76-NkfRv030ehWsoCxLQT7i8jlS_",
  },
  {
    origin: "http://localhost:5173/",
    email: "bob@example.org",
    password: "correct horse battery staple",
    proof: "K-Lz9NtUsuIfBMlorCtV-G1DrS2RmEh7V8hbbHSYwLo",
    vaultKey: "reSRBeyZwIWtzAbKyleT0CRnbDtNl9JPdjGnxo99W4c",
    sealed:
      "AcqoisagUWHEcKah6usMIs-QlqwVRRk9IczacKxzRrTeLE-XsvE2Jra-ICm4DNLMFkaq142mVLEsQwd3Nak5OF-qlJJPaipkJudhHTAW0TXquLgtAj8Rh_jTCnO1W_RKrNI4iWqxk2axNy1C-l2JZNil",
  },
];
const ACCOUNT = "AAAAAAAAAAAAAAAAAAAAAAAA";
const PLAIN = '{"version":1,"entries":{"model":"gpt-realtime-mini","openai":"sk-test-секрет"}}';

describe("crypto compatibility with the Android app", () => {
  for (const vector of VECTORS) {
    it(`derives the same proof and vault key for ${vector.email}`, async () => {
      const raw = await deriveRaw(vector.origin, vector.email, vector.password);
      expect(raw.proof).toBe(vector.proof);
      expect(encode(raw.vaultKey)).toBe(vector.vaultKey);
    });

    it(`opens a vault the app sealed for ${vector.email}`, async () => {
      const key = await importVaultKey(decode(vector.vaultKey));
      expect(await open(key, ACCOUNT, vector.sealed)).toBe(PLAIN);
    });
  }

  it("seals an envelope of version, nonce and ciphertext that opens only in its own account", async () => {
    // As VaultTest.encryptedSettingsOpenWithTheSamePasswordAndOnlyInTheirOwnAccount.
    const first = await deriveRaw("https://jarvis.example.com/", "alice@example.com", "Пароль с пробелами");
    const other = await deriveRaw("https://other.example.com/", "alice@example.com", "Пароль с пробелами");
    expect(other.proof).not.toBe(first.proof);
    expect(encode(other.vaultKey)).toBe(encode(first.vaultKey));

    const key = await importVaultKey(first.vaultKey.slice());
    const settings = '{"plugin":"секрет"}';
    const sealed = await seal(key, "alice", settings);
    const raw = decode(sealed);
    expect(raw[0]).toBe(1);
    expect(raw.length).toBe(1 + 12 + new TextEncoder().encode(settings).length + 16);
    expect(await seal(key, "alice", settings)).not.toBe(sealed);
    expect(await open(key, "alice", sealed)).toBe(settings);
    await expect(open(key, "bob", sealed)).rejects.toThrow();
    await expect(open(await importVaultKey(decode(first.proof)), "alice", sealed)).rejects.toThrow();
    const wrongVersion = raw.slice();
    wrongVersion[0] = 2;
    await expect(open(key, "alice", encode(wrongVersion))).rejects.toThrow("Invalid vault format");
  }, 30_000);
});

describe("base64url", () => {
  it("round-trips every length without padding and accepts padded input", () => {
    for (let length = 0; length < 40; length++) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 37 + length) & 0xff);
      const text = encode(bytes);
      expect(text).toMatch(/^[A-Za-z0-9_-]*$/);
      expect(Array.from(decode(text))).toEqual(Array.from(bytes));
      const standard = btoa(String.fromCharCode(...bytes));
      expect(text).toBe(standard.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""));
    }
    expect(Array.from(decode("-_8="))).toEqual([0xfb, 0xff]);
    expect(() => decode("ab+/")).toThrow();
    expect(() => decode("a")).toThrow();
  });
});
