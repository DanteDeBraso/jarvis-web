import { describe, expect, it } from "vitest";
import { UserError } from "../src/lib/errors.ts";
import {
  ToolRegistry,
  briefing,
  callPlugin,
  definitions,
  pluginInput,
  pluginKey,
  toolArguments,
  type Json,
} from "../src/lib/tools.ts";
import type { Plugin, Snapshot } from "../src/lib/vault.ts";

const LIGHTS: Plugin = { id: "11111111-aaaa-bbbb-cccc-000000000001", name: "Lights", description: "Turns lights on.", url: "https://a.test", token: "" };
const NOTES: Plugin = { id: "22222222-aaaa-bbbb-cccc-000000000002", name: "Notes", description: "Saves a note.", url: "https://b.test", token: "" };
const names = (tools: { name: string }[]) => tools.map((tool) => tool.name);

describe("tool definitions (ToolRegistryTest, without confirm_action)", () => {
  it("are the same with a machine however many plugins there are", () => {
    const tools = definitions(true, [LIGHTS, NOTES]);
    expect(names(tools)).toEqual([
      "end_conversation",
      "wait_for_user",
      "cancel_action",
      "find_threads",
      "thread_status",
      "send_to_thread",
      "find_tool",
      "use_tool",
      "more",
    ]);
    expect(names(definitions(true, []))).toEqual(names(tools));
    for (const tool of tools) {
      for (const required of tool.parameters.required) expect(tool.parameters.properties).toHaveProperty(required);
      expect(tool.description).not.toBe("");
      expect(tool.parameters.additionalProperties).toBe(false);
    }
    expect(JSON.stringify(tools)).not.toContain("confirm_action");
  });

  it("make each plugin its own tool without a machine", () => {
    const tools = definitions(false, [LIGHTS]);
    expect(names(tools)).toEqual(["end_conversation", "wait_for_user", "cancel_action", "plugin_11111111aaaabbbbcccc000000000001"]);
    expect(tools[3]!.description).toBe("Lights. Turns lights on. The user confirms on the screen before this tool is invoked.");
    // With nothing that could ask for a confirmation there is nothing to cancel.
    expect(names(definitions(false, []))).toEqual(["end_conversation", "wait_for_user"]);
  });
});

describe("helpers ported from the app", () => {
  it("find tool arguments under the names the model uses", () => {
    for (const shape of [
      '{"tool":"create_issue","args":{"title":"Fix login"}}',
      '{"tool":"create_issue","machine":"Mac","parameters":{"title":"Fix login"}}',
      '{"tool":"create_issue","arguments":{"title":"Fix login"}}',
      '{"tool":"create_issue","machine":"Mac","title":"Fix login"}',
    ]) {
      expect(toolArguments(JSON.parse(shape)), shape).toEqual({ title: "Fix login" });
    }
    expect(toolArguments({ tool: "t3_project_list" })).toEqual({});
    expect(pluginInput({ input: "on" })).toBe("on");
    expect(pluginInput({ room: "hall" })).toBe('{"room":"hall"}');
    expect(pluginInput("bare")).toBe("bare");
    expect(pluginInput(null)).toBe("");
  });

  it("brief the model on linked machines and the names the server found", () => {
    const text = briefing({
      tools: 63,
      sources: [{ name: "MacBook Pro", tools: 63 }, { name: "Anna's Air", tools: 48, through: "MacBook Pro" }],
      names: { "Anna's Air": ["atlas3", "Invoices"], "Gaming PC": [] },
    });
    expect(text.startsWith("Machines linked to MacBook Pro and reached through it: Anna's Air.")).toBe(true);
    expect(text).toContain("by machine: Anna's Air: atlas3, Invoices. The user says them aloud");
    expect(text).not.toContain("Gaming PC");
    expect(briefing({ tools: 63, sources: [{ name: "MacBook Pro", tools: 63 }] })).toBe("");
  });

  it("give plugins readable, unique search names (ToolGatewayTest)", () => {
    const taken = new Map<string, Plugin>();
    expect(pluginKey({ id: "11111111-aaaa-bbbb-cccc-000000000001", name: "Home Lights!" }, taken)).toBe("plugin/home-lights");
    taken.set("plugin/home-lights", LIGHTS);
    expect(pluginKey({ id: "22222222-aaaa-bbbb-cccc-000000000002", name: "home lights" }, taken)).toBe("plugin/home-lights-22222222");
    expect(pluginKey({ id: "33333333-aaaa-bbbb-cccc-000000000003", name: "Світло" }, taken)).toBe("plugin/plugin");
  });
});

describe("tool gateway requests", () => {
  const HOST = "0f8fad5b-d9cb-469f-a165-70867728950e";
  const READONLY = "1b4e28ba-2fa1-41d2-883f-0016d3cca427";
  const OLD = "6fa459ea-ee8a-4ca4-894e-db77e160355e";
  const snapshot: Snapshot = new Map([
    ["openai", "sk-user"],
    ["host." + HOST, JSON.stringify({ id: HOST, name: "Mac", url: "http://100.90.0.12:3773/", write: true, token: "SEND".repeat(6), mcp: "MCP1".repeat(6) })],
    ["host." + READONLY, JSON.stringify({ id: READONLY, name: "Air", url: "https://air.example.test/", write: false, token: "", mcp: "MCP2".repeat(6) })],
    // A machine saved before tools needed their own token cannot reach the gateway.
    ["host." + OLD, JSON.stringify({ id: OLD, name: "Old", url: "https://old.example.test/", write: true, token: "x".repeat(24) })],
    ["plugin." + LIGHTS.id, JSON.stringify({ ...LIGHTS, url: "https://hooks.example.com/lights", token: "bearer" })],
  ]);
  // In the order of their vault keys, as the app lists them after a sync.
  const sources = [
    { id: HOST, name: "Mac", url: "http://100.90.0.12:3773/", token: "MCP1".repeat(6), send_token: "SEND".repeat(6) },
    { id: READONLY, name: "Air", url: "https://air.example.test/", token: "MCP2".repeat(6) },
  ];

  function registry(reply: Json = { ok: true }) {
    const bodies: Json[] = [];
    const tools = new ToolRegistry(snapshot, async (body) => (bodies.push(body), reply), async () => ({ output: "done" }), "conv-1");
    return { tools, bodies };
  }

  it("send each call with the machines' credentials and the conversation", async () => {
    const { tools, bodies } = registry();
    await tools.resolve("find_threads", "{}");
    await tools.resolve("thread_status", '{"thread":"t2","machine":"Mac"}');
    await tools.resolve("send_to_thread", '{"thread":"t1","message":"run the tests"}');
    await tools.resolve("find_tool", '{"request":"open pull requests","names":["atlas3"]}');
    await tools.resolve("use_tool", '{"tool":" t3_project_list ","parameters":{"limit":3},"machine":"Air"}');
    await tools.resolve("more", '{"handle":"m1"}');
    const common = { sources, conversation: "conv-1" };
    expect(bodies).toEqual([
      { action: "threads", query: "", machine: "", ...common },
      { action: "thread", thread: "t2", machine: "Mac", ...common },
      { action: "send", thread: "t1", message: "run the tests", machine: "", ...common },
      {
        action: "find",
        openai_key: "sk-user",
        request: "open pull requests",
        machine: "",
        names: ["atlas3"],
        extras: [{ key: "plugin/lights", does: "Lights. Turns lights on." }],
        ...common,
      },
      { action: "call", tool: "t3_project_list", args: { limit: 3 }, machine: "Air", ...common },
      { action: "more", handle: "m1", ...common },
    ]);
    expect(tools.context()).toBe(
      "Connected T3 Code machines: Mac (can receive messages), Air (read only). Plugins reachable through find_tool: Lights.",
    );
  });

  it("turn a confirmation request into an action that waits for the screen, approved by its id", async () => {
    const { tools, bodies } = registry({ confirm: { id: "abc123", summary: "Mac · t3_thread_send\nmessage: hi", risk: "write" } });
    const invocation = await tools.resolve("use_tool", '{"tool":"t3_thread_send","args":{"message":"hi"}}');
    expect(invocation.confirm).toBe(true);
    expect(invocation.summary).toBe("Mac · t3_thread_send\nmessage: hi");
    expect(bodies.length).toBe(1);
    await invocation.run();
    expect(bodies[1]).toEqual({ action: "approve", id: "abc123", sources, conversation: "conv-1" });
  });

  it("confirm a plugin call with its address and input before it runs", async () => {
    const { tools, bodies } = registry();
    const invocation = await tools.resolve("use_tool", '{"tool":"plugin/lights","args":{"input":"hall on"}}');
    expect(invocation).toMatchObject({ confirm: true, summary: "Lights · hooks.example.com\nhall on" });
    expect(bodies.length).toBe(0);
    await expect(tools.resolve("use_tool", JSON.stringify({ tool: "plugin/lights", args: { input: "x".repeat(12001) } }))).rejects.toEqual(
      new UserError("plugin_request_large"),
    );
    await expect(tools.resolve("plugin_unknown", '{"input":"x"}')).rejects.toEqual(new UserError("plugin_tool_missing"));
  });

  it("call a webhook plugin with its bearer token and cut a long reply", async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const fetcher = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response("y".repeat(9000));
    }) as unknown as typeof fetch;
    const result = await callPlugin({ ...LIGHTS, url: "https://hooks.example.com/lights", token: "bearer" }, "hall on", fetcher);
    expect(seen!.url).toBe("https://hooks.example.com/lights");
    expect(seen!.init.method).toBe("POST");
    expect(seen!.init.body).toBe('{"input":"hall on"}');
    expect((seen!.init.headers as Record<string, string>).Authorization).toBe("Bearer bearer");
    expect(result).toEqual({ output: "y".repeat(8000), truncated: true });
  });

  it("list the machines ahead of the first request and brief the model", async () => {
    const { tools, bodies } = registry({ sources: [{ name: "Mac" }], names: { Mac: ["atlas3"] } });
    expect(await tools.warm()).toContain("Mac: atlas3.");
    expect(bodies[0]).toEqual({ action: "sync", sources, conversation: "conv-1" });
  });
});
