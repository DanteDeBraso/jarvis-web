// The tools the voice model sees and what each call does (a port of the Android app's ToolRegistry
// and ToolGateway). With a T3 machine connected the set is fixed: thread shortcuts plus a search
// over everything else the machines and plugins offer. Without one, each plugin is its own tool.
//
// The app's confirm_action tool, the model's word that the user agreed aloud, is left out on
// purpose: here only the Run button on the screen confirms an action.

import { HttpFailure, UserError } from "./errors.ts";
import type { Host, Plugin, Snapshot } from "./vault.ts";
import { hosts, openAiKey, plugins } from "./vault.ts";

export const END_CONVERSATION = "end_conversation";
/** The model's way to answer with silence. */
export const WAIT = "wait_for_user";
/** Withdraws the action that is waiting for the user's confirmation. */
export const CANCEL = "cancel_action";
/** The app's voice confirmation. It is not offered here; a call to it is refused. */
export const CONFIRM = "confirm_action";

export type Json = Record<string, unknown>;

export interface ToolDefinition {
  type: "function";
  name: string;
  description: string;
  parameters: { type: "object"; properties: Json; required: string[]; additionalProperties: false };
}

/** What a call does: an answer for the model at once, or an action the user confirms on the screen first. */
export interface Invocation {
  /** What the user sees on the confirmation card; empty when nothing needs confirming. */
  summary: string;
  confirm: boolean;
  run: () => Promise<Json>;
}

/** Sends one request to Jarvis Cloud's tool gateway, POST /v1/tools. */
export type Gateway = (body: Json) => Promise<Json>;
/** Calls a webhook plugin, which the page reaches itself. */
export type PluginCaller = (plugin: Plugin, input: string) => Promise<Json>;

function text(description: string): Json {
  return { type: "string", description };
}

function tool(name: string, description: string, properties: Json, ...required: string[]): ToolDefinition {
  return { type: "function", name, description, parameters: { type: "object", properties, required, additionalProperties: false } };
}

export function pluginToolName(plugin: Pick<Plugin, "id">): string {
  return "plugin_" + plugin.id.replaceAll("-", "");
}

/** A readable, unique search name such as `plugin/lights`. */
export function pluginKey(plugin: Pick<Plugin, "id" | "name">, taken: { has(key: string): boolean }): string {
  let slug = plugin.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (slug.length > 40) slug = slug.substring(0, 40);
  const key = "plugin/" + (slug === "" ? "plugin" : slug);
  return taken.has(key) ? key + "-" + plugin.id.substring(0, 8) : key;
}

/** The definitions for a setup with or without a connected machine. */
export function definitions(machines: boolean, pluginList: readonly Plugin[]): ToolDefinition[] {
  const tools: ToolDefinition[] = [
    tool(
      END_CONVERSATION,
      "End the current conversation and hang up. Call only when the user explicitly asks Jarvis to end this conversation.",
      {},
    ),
    tool(
      WAIT,
      "Stay quiet and keep listening. Call this instead of answering when the latest audio holds no clear " +
        "words meant for you: silence, noise, a cough, other people talking, or an echo of your own voice. " +
        "Never call it when the user said something to you, however short.",
      {},
    ),
  ];
  if (machines || pluginList.length > 0) {
    tools.push(
      tool(
        CANCEL,
        "Cancel the action that is waiting for the user's confirmation. Call it only when the user " +
          "clearly refuses that action or no longer wants it. A question about it, or not having " +
          "heard you, is not a refusal.",
        {},
      ),
    );
  }
  if (!machines) {
    // Without a machine there is no gateway to search, so each plugin is its own tool.
    for (const plugin of pluginList) {
      tools.push(
        tool(
          pluginToolName(plugin),
          plugin.name + ". " + plugin.description + " The user confirms on the screen before this tool is invoked.",
          { input: text("Input requested by the plugin. Use text or a JSON string.") },
          "input",
        ),
      );
    }
    return tools;
  }
  const machine = text("Machine name. Omit to use every connected machine.");
  const thread = text("A ref from an earlier result such as t2, or the thread title as the user said it.");
  tools.push(
    tool(
      "find_threads",
      "List the user's recent coding-agent threads on their T3 machines, or find threads by title or topic. " +
        "Returns each thread's state and a short ref.",
      {
        query: text("One or two words from the title or topic; titles are mostly English. Omit for recent threads."),
        machine,
      },
    ),
    tool(
      "thread_status",
      "Get one thread's state and the agent's latest reply. Use before answering about progress or results.",
      { thread, machine },
      "thread",
    ),
    tool(
      "send_to_thread",
      "Send the user's instruction to an existing thread. The user confirms before it is sent.",
      { thread, message: text("The instruction in the user's words."), machine },
      "thread",
      "message",
    ),
    tool(
      "find_tool",
      "Reach anything else the connected machines and plugins can do: projects, pull requests, issues, CI, " +
        "scheduled tasks, settings and more. Returns either the answer under `ran`, or candidate " +
        "tools under `matches` for use_tool. Call it once per user request.",
      {
        request: text(
          "The user's latest request copied word for word, in their language. " +
            "Do not rephrase it, add details or mention earlier topics.",
        ),
        names: {
          type: "array",
          items: { type: "string" },
          description: "Titles the user mentioned, such as a thread or project name, or refs from earlier results.",
        },
        machine,
      },
      "request",
    ),
    tool(
      "use_tool",
      "Call a tool that find_tool returned, by its exact name. Changes wait for the user's confirmation.",
      {
        tool: text("The tool name exactly as find_tool returned it."),
        args: {
          type: "object",
          additionalProperties: true,
          description: "Arguments as find_tool described them. Use refs (t1, p2) and # tokens from earlier results.",
        },
        machine,
      },
      "tool",
    ),
    tool("more", "Continue a long list from an earlier answer that carried a `more` handle.", {
      handle: text("The `more` value from that answer."),
    }, "handle"),
  );
  return tools;
}

/** What the model should know about this setup, appended to the session instructions. */
export function context(machines: readonly Host[], pluginNames: readonly string[]): string {
  if (machines.length === 0) return "";
  let out =
    "Connected T3 Code machines: " +
    machines.map((host) => host.name + (host.write ? " (can receive messages)" : " (read only)")).join(", ") +
    ".";
  if (pluginNames.length > 0) out += " Plugins reachable through find_tool: " + pluginNames.join(", ") + ".";
  return out;
}

/**
 * What the server found on the machines, as text for the voice model: the machines reached
 * through a connected one, and what the user's projects and repositories are called. The model
 * hears a name it has never seen as the nearest ordinary word, "atlas3" as "at last 3".
 */
export function briefing(synced: Json): string {
  let out = "";
  const linked = new Map<string, string[]>();
  const sources = Array.isArray(synced.sources) ? synced.sources : [];
  for (const source of sources) {
    if (!isObject(source)) continue;
    const through = optString(source, "through");
    if (through === "") continue;
    const list = linked.get(through) ?? [];
    list.push(optString(source, "name"));
    linked.set(through, list);
  }
  for (const [through, names] of linked) {
    out += `Machines linked to ${through} and reached through it: ${names.join(", ")}. Name them as \`machine\` like any other. `;
  }
  const names = isObject(synced.names) ? synced.names : null;
  let known = "";
  for (const machine of names ? Object.keys(names) : []) {
    const list = names![machine];
    if (!Array.isArray(list) || list.length === 0) continue;
    known += " " + machine + ": " + list.map((item) => stringOf(item)).join(", ") + ".";
  }
  if (known !== "") {
    out +=
      "Names of the user's projects and repositories, by machine:" +
      known +
      " The user says them aloud, sometimes with the sounds of another language. When a word " +
      "sounds like one of these names, it is that name: write it in tool calls exactly as it is " +
      "written here.";
  }
  return out.trim();
}

/**
 * The tool's own arguments. The voice model does not always use the field the schema names:
 * it was seen sending them as `parameters`, and may also spread them next to `tool`.
 */
export function toolArguments(call: Json): unknown {
  for (const name of ["args", "arguments", "parameters", "params"]) {
    const value = call[name];
    if (value !== undefined && value !== null) return value;
  }
  const rest: Json = {};
  for (const [key, value] of Object.entries(call)) if (key !== "tool" && key !== "machine") rest[key] = value;
  return rest;
}

/** The search describes a plugin's argument as `input`; a model may also pass bare text. */
export function pluginInput(args: unknown): string {
  if (isObject(args)) return "input" in args ? optString(args, "input") : JSON.stringify(args);
  if (args === undefined || args === null) return "";
  return typeof args === "string" ? args : JSON.stringify(args);
}

function brief(value: string): string {
  const line = value.replace(/\s+/g, " ").trim();
  return line.length <= 300 ? line : line.substring(0, 300);
}

/** The registry for one conversation. */
export class ToolRegistry {
  /** Names this conversation to the gateway. */
  readonly conversation: string;
  readonly machines: readonly Host[];
  private readonly snapshot: Snapshot;
  private readonly gateway: Gateway;
  private readonly callPlugin: PluginCaller;
  /** Webhook plugins by the name the search knows them under. */
  private readonly plugins = new Map<string, Plugin>();

  constructor(snapshot: Snapshot, gateway: Gateway, callPlugin: PluginCaller, conversation: string = crypto.randomUUID()) {
    this.snapshot = snapshot;
    this.gateway = gateway;
    this.callPlugin = callPlugin;
    this.conversation = conversation;
    this.machines = hosts(snapshot).filter((host) => host.tools);
    for (const plugin of plugins(snapshot)) this.plugins.set(pluginKey(plugin, this.plugins), plugin);
  }

  definitions(): ToolDefinition[] {
    return definitions(this.machines.length > 0, [...this.plugins.values()]);
  }

  context(): string {
    return context(this.machines, [...this.plugins.values()].map((plugin) => plugin.name));
  }

  /** The gateway request for an action: the action plus the machines' credentials and this conversation. */
  body(action: Json): Json {
    const sources = this.machines.map((host) => {
      const source: Json = { id: host.id, name: host.name, url: host.url, token: host.toolsToken };
      if (host.sendToken !== "") source.send_token = host.sendToken;
      return source;
    });
    return { ...action, sources, conversation: this.conversation };
  }

  request(action: Json): Promise<Json> {
    return this.gateway(this.body(action));
  }

  /** Lists the machines' tools ahead of the first request. Returns what the model should know from it, or "". */
  async warm(): Promise<string> {
    if (this.machines.length === 0) return "";
    try {
      return briefing(await this.request({ action: "sync" }));
    } catch {
      return "";
    }
  }

  async resolve(name: string, argumentsJson: string): Promise<Invocation> {
    const parsed: unknown = JSON.parse(argumentsJson);
    if (!isObject(parsed)) throw new SyntaxError("Tool arguments must be a JSON object");
    const args = parsed;
    const machine = optString(args, "machine");
    switch (name) {
      case "find_threads":
        return this.answer(await this.request({ action: "threads", query: optString(args, "query"), machine }));
      case "thread_status":
        return this.answer(await this.request({ action: "thread", thread: getString(args, "thread"), machine }));
      case "send_to_thread":
        return this.answer(
          await this.request({ action: "send", thread: getString(args, "thread"), message: getString(args, "message"), machine }),
        );
      case "find_tool": {
        const action: Json = { action: "find", openai_key: openAiKey(this.snapshot), request: getString(args, "request"), machine };
        if (Array.isArray(args.names)) action.names = args.names;
        const extras = [...this.plugins].map(([key, plugin]) => ({ key, does: brief(plugin.name + ". " + plugin.description) }));
        if (extras.length > 0) action.extras = extras;
        return this.answer(await this.request(action));
      }
      case "use_tool": {
        const toolName = getString(args, "tool").trim();
        const toolArgs = toolArguments(args);
        const plugin = this.plugins.get(toolName);
        if (plugin) return this.invocation(plugin, pluginInput(toolArgs));
        return this.answer(await this.request({ action: "call", tool: toolName, args: toolArgs ?? {}, machine }));
      }
      case "more":
        return this.answer(await this.request({ action: "more", handle: getString(args, "handle") }));
      default: {
        const plugin = [...this.plugins.values()].find((value) => pluginToolName(value) === name);
        if (!plugin) throw new UserError("plugin_tool_missing");
        return this.invocation(plugin, getString(args, "input"));
      }
    }
  }

  /**
   * A gateway reply is the tool's output, unless it asks for confirmation: then the user sees the
   * server's summary and approving sends the one-time id back.
   */
  private answer(reply: Json): Invocation {
    const confirm = reply.confirm;
    if (!isObject(confirm)) return { summary: "", confirm: false, run: async () => reply };
    const id = getString(confirm, "id");
    return { summary: getString(confirm, "summary"), confirm: true, run: () => this.request({ action: "approve", id }) };
  }

  private invocation(plugin: Plugin, input: string): Invocation {
    if (input.length > 12000) throw new UserError("plugin_request_large");
    // A webhook carries no mark of what it does, so it is confirmed on the screen that shows its address and input.
    return {
      summary: plugin.name + " · " + new URL(plugin.url.trim()).hostname + "\n" + input,
      confirm: true,
      run: () => this.callPlugin(plugin, input),
    };
  }
}

/** Calls a webhook plugin from the page: POST {"input": ...} with its bearer token. The reply is cut at 8000 characters. */
export async function callPlugin(plugin: Plugin, input: string, fetcher: typeof fetch = (i, o) => fetch(i, o)): Promise<Json> {
  const headers: Record<string, string> = { "Content-Type": "application/json; charset=utf-8" };
  if (plugin.token.trim() !== "") headers.Authorization = "Bearer " + plugin.token;
  const response = await fetcher(new URL(plugin.url.trim()).href, {
    method: "POST",
    headers,
    body: JSON.stringify({ input }),
    redirect: "error",
    credentials: "omit",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new HttpFailure(response.status);
  const limit = 8000;
  const body = await response.text();
  const truncated = body.length > limit;
  return { output: truncated ? body.substring(0, limit) : body, truncated };
}

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === undefined || value === null) return "";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/** org.json's optString: "" when missing, other values as text. */
function optString(object: Json, key: string): string {
  return stringOf(object[key]);
}

/** org.json's getString: a missing or null value is an error. */
function getString(object: Json, key: string): string {
  const value = object[key];
  if (value === undefined || value === null || typeof value === "object") throw new TypeError(`Missing ${key}`);
  return String(value);
}
