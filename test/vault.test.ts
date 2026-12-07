import { describe, expect, it } from "vitest";
import { Vault, type Session } from "../src/lib/account.ts";
import type { CloudClient, Remote } from "../src/lib/cloud.ts";
import { importVaultKey, open, seal } from "../src/lib/crypto.ts";
import { UserError } from "../src/lib/errors.ts";
import {
  DEFAULT_MODEL,
  EMPTY,
  decodeSnapshot,
  encodeSnapshot,
  hosts,
  merge,
  model,
  plugins,
  withMachine,
  withOpenAi,
  withoutMachine,
  withoutOpenAiKey,
  type Snapshot,
} from "../src/lib/vault.ts";

const snap = (entries: Record<string, string>): Snapshot => new Map(Object.entries(entries));
const plain = (snapshot: Snapshot) => Object.fromEntries([...snapshot].sort(([a], [b]) => (a < b ? -1 : 1)));

const HOST_ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const PLUGIN_ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
// A machine and a plugin as the Android app writes them (Config.snapshot), with its own key order.
const APP_HOST = `{"id":"${HOST_ID}","name":"MacBook Pro","url":"http:\\/\\/100.90.0.12:3773\\/","write":true,"token":"${"s".repeat(40)}","mcp":"${"t".repeat(40)}"}`;
const APP_PLUGIN = `{"id":"${PLUGIN_ID}","name":"Lights","description":"Turns lights on.","url":"https:\\/\\/hooks.example.com\\/lights","token":"bearer"}`;

describe("vault codec", () => {
  it("writes the app's format with sorted keys and reads it back", () => {
    const snapshot = snap({ openai: "sk-1", "host.b": "B", model: "gpt-realtime", "plugin.a": "A \"quoted\" ✓" });
    const raw = encodeSnapshot(snapshot);
    expect(raw).toBe(
      '{"version":1,"entries":{"host.b":"B","model":"gpt-realtime","openai":"sk-1","plugin.a":"A \\"quoted\\" ✓"}}',
    );
    expect(plain(decodeSnapshot(raw))).toEqual(plain(snapshot));
    expect(decodeSnapshot("")).toBe(EMPTY);
  });

  it("refuses other versions and entries that are not text", () => {
    expect(() => decodeSnapshot('{"version":2,"entries":{}}')).toThrow("Unsupported vault version");
    expect(() => decodeSnapshot('{"version":1,"entries":{"model":5}}')).toThrow("Invalid vault entry");
    expect(() => decodeSnapshot("not json")).toThrow();
  });

  it("reads machines and plugins the app saved, and skips entries that do not fit", () => {
    const snapshot = snap({
      ["host." + HOST_ID]: APP_HOST,
      "host.not-a-uuid": APP_HOST,
      ["host.11111111-2222-4333-8444-555555555555"]: '{"id":"11111111-2222-4333-8444-555555555555","name":"x","url":"http://h/path","write":false,"token":""}',
      ["plugin." + PLUGIN_ID]: APP_PLUGIN,
    });
    expect(hosts(snapshot)).toEqual([
      {
        id: HOST_ID,
        name: "MacBook Pro",
        url: "http://100.90.0.12:3773/",
        write: true,
        sendToken: "s".repeat(40),
        toolsToken: "t".repeat(40),
        tools: true,
      },
    ]);
    expect(plugins(snapshot)).toEqual([
      { id: PLUGIN_ID, name: "Lights", description: "Turns lights on.", url: "https://hooks.example.com/lights", token: "bearer" },
    ]);
  });
});

describe("vault merge", () => {
  it("keeps independent changes and deletions (VaultTest)", () => {
    const base = snap({ "plugin.a": "base A", "plugin.b": "base B", "host.c": "base C" });
    const local = snap({ "plugin.a": "local A", "host.c": "base C" });
    const remote = snap({ "plugin.a": "remote A", "plugin.b": "base B", "host.c": "remote C", "plugin.d": "remote D" });
    expect(plain(merge(base, local, remote))).toEqual({ "plugin.a": "local A", "host.c": "remote C", "plugin.d": "remote D" });
  });
});

describe("settings edits", () => {
  const start = snap({ openai: "sk-old", ["plugin." + PLUGIN_ID]: APP_PLUGIN, ["host." + HOST_ID]: APP_HOST });

  it("saves the model, and the key only when one was typed", () => {
    const edited = withOpenAi(start, "gpt-realtime", "  sk-new  ");
    expect(edited.get("model")).toBe("gpt-realtime");
    expect(edited.get("openai")).toBe("sk-new");
    const unchanged = withOpenAi(edited, DEFAULT_MODEL, " ");
    expect(unchanged.has("model")).toBe(false);
    expect(model(unchanged)).toBe(DEFAULT_MODEL);
    expect(unchanged.get("openai")).toBe("sk-new");
    expect(withoutOpenAiKey(unchanged).has("openai")).toBe(false);
    expect(() => withOpenAi(start, "bad model!", "")).toThrow();
  });

  it("adds a machine as the app writes it, replaces one at the same address and leaves other entries byte for byte", () => {
    const line = { url: "https://t3.example.test/", toolsToken: "T".repeat(30), sendToken: "" };
    const added = withMachine(start, "Laptop", line, () => "9b2f8a3e-1c4d-4e5f-8a6b-7c8d9e0f1a2b");
    expect(JSON.parse(added.get("host.9b2f8a3e-1c4d-4e5f-8a6b-7c8d9e0f1a2b")!)).toEqual({
      id: "9b2f8a3e-1c4d-4e5f-8a6b-7c8d9e0f1a2b",
      name: "Laptop",
      url: "https://t3.example.test/",
      write: false,
      token: "",
      mcp: "T".repeat(30),
    });
    expect(added.get("host." + HOST_ID)).toBe(APP_HOST);
    expect(added.get("plugin." + PLUGIN_ID)).toBe(APP_PLUGIN);

    const replaced = withMachine(added, "Laptop 2", { ...line, sendToken: "S".repeat(30) }, () => "unused");
    expect(hosts(replaced).map((host) => [host.name, host.write])).toEqual([
      ["MacBook Pro", true],
      ["Laptop 2", true],
    ]);
    expect(withoutMachine(replaced, HOST_ID).has("host." + HOST_ID)).toBe(false);
  });
});

describe("saving with a conflict", () => {
  const ACCOUNT = "abcdefghijklmnopqrstuvwx";

  async function setup(remotes: Snapshot[]) {
    const key = await importVaultKey(crypto.getRandomValues(new Uint8Array(32)));
    const session = { accountId: ACCOUNT, token: "t".repeat(43), vaultKey: key } as Session;
    const sealed: Remote[] = [];
    for (const [index, snapshot] of remotes.entries()) {
      sealed.push({ revision: index + 1, blob: await seal(key, ACCOUNT, encodeSnapshot(snapshot)) });
    }
    let current = sealed[0]!;
    const puts: { revision: number; snapshot: Snapshot }[] = [];
    let conflictsLeft = remotes.length - 1;
    const client = {
      getVault: async () => current,
      putVault: async (_token: string, revision: number, blob: string) => {
        puts.push({ revision, snapshot: decodeSnapshot(await open(key, ACCOUNT, blob)) });
        if (conflictsLeft > 0) {
          // Another device saved first.
          current = sealed[remotes.length - conflictsLeft]!;
          conflictsLeft--;
          return { saved: false, value: current };
        }
        current = { revision: current.revision + 1, blob };
        return { saved: true, value: current };
      },
    } as unknown as CloudClient;
    return { vault: await Vault.load(client, session), puts };
  }

  it("merges the edit into the newer revision and saves again", async () => {
    const base = snap({ openai: "k1", ["plugin." + PLUGIN_ID]: APP_PLUGIN });
    const newer = snap({ openai: "k2", ["plugin." + PLUGIN_ID]: APP_PLUGIN, ["host." + HOST_ID]: APP_HOST });
    const { vault, puts } = await setup([base, newer]);
    expect(plain(vault.snapshot)).toEqual(plain(base));

    const saved = await vault.save((snapshot) => withOpenAi(snapshot, "gpt-realtime", ""));
    expect(puts.map((put) => put.revision)).toEqual([1, 2]);
    expect(plain(puts[0]!.snapshot)).toEqual({ ...plain(base), model: "gpt-realtime" });
    expect(plain(saved)).toEqual({ ...plain(newer), model: "gpt-realtime" });
    expect(vault.revision).toBe(3);
  });

  it("lets the user's own change win over the other device's change to the same entry", async () => {
    const base = snap({ openai: "k1" });
    const { vault } = await setup([base, snap({ openai: "k2", model: "gpt-realtime-mini" })]);
    const saved = await vault.save((snapshot) => withOpenAi(snapshot, DEFAULT_MODEL, "k3"));
    expect(plain(saved)).toEqual({ openai: "k3", model: "gpt-realtime-mini" });
  });

  it("gives up after three conflicts", async () => {
    const { vault, puts } = await setup([snap({}), snap({ openai: "a" }), snap({ openai: "b" }), snap({ openai: "c" })]);
    await expect(vault.save((snapshot) => withOpenAi(snapshot, "gpt-realtime", ""))).rejects.toEqual(new UserError("cloud_sync_conflict"));
    expect(puts.length).toBe(3);
  });

  it("does not write when the edit changes nothing", async () => {
    const { vault, puts } = await setup([snap({ openai: "k1" })]);
    await vault.save((snapshot) => withOpenAi(snapshot, DEFAULT_MODEL, ""));
    expect(puts.length).toBe(0);
  });
});
