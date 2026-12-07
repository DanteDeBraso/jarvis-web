import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Conversation, IDLE_MS, type Approval, type EndReason, type VoiceSession } from "../src/lib/conversation.ts";
import type { RealtimeEvents } from "../src/lib/realtime.ts";
import type { Json } from "../src/lib/tools.ts";

const HOST = "0f8fad5b-d9cb-469f-a165-70867728950e";
const SNAPSHOT = new Map([
  ["openai", "sk-user"],
  ["host." + HOST, JSON.stringify({ id: HOST, name: "Mac", url: "http://100.90.0.12:3773/", write: true, token: "S".repeat(24), mcp: "T".repeat(24) })],
]);

class FakeSession implements VoiceSession {
  ready = false;
  sent: { kind: string; value: unknown }[] = [];
  closed = false;
  connect = async () => undefined;
  toolOutput(callId: string, output: Json) {
    this.sent.push({ kind: "output", value: { callId, output } });
  }
  dismiss(callId: string) {
    this.sent.push({ kind: "dismiss", value: callId });
  }
  report(text: string) {
    this.sent.push({ kind: "report", value: text });
  }
  inform(text: string) {
    this.sent.push({ kind: "inform", value: text });
  }
  respond() {
    this.sent.push({ kind: "respond", value: null });
  }
  close() {
    this.closed = true;
  }
  outputs() {
    return this.sent.filter((item) => item.kind === "output").map((item) => item.value as { callId: string; output: Json });
  }
}

async function started(gatewayReply: (body: Json) => Json) {
  const session = new FakeSession();
  let events!: RealtimeEvents;
  const bodies: Json[] = [];
  const view = {
    approvals: [] as (Approval | null)[],
    ended: [] as EndReason[],
    notes: [] as string[],
    phase: vi.fn(),
    userTurn: vi.fn(),
    userText: vi.fn(),
    assistantDelta: vi.fn(),
    assistantDone: vi.fn(),
    note(text: string) {
      this.notes.push(text);
    },
    approval(approval: Approval | null) {
      this.approvals.push(approval);
    },
  };
  const conversation = new Conversation({
    snapshot: SNAPSHOT,
    gateway: async (body) => (bodies.push(body), gatewayReply(body)),
    callPlugin: async () => ({}),
    ukrainian: false,
    view: { ...view, ended: (reason) => view.ended.push(reason), note: (text) => view.note(text), approval: (a) => view.approval(a) },
    microphone: async () => ({ getTracks: () => [] }) as unknown as MediaStream,
    createSession: (setup) => {
      events = setup.events;
      expect(setup.apiKey).toBe("sk-user");
      expect(setup.model).toBe("gpt-realtime-2.1-mini");
      expect((setup.tools as { name: string }[]).map((tool) => tool.name)).not.toContain("confirm_action");
      return session;
    },
  });
  await conversation.start();
  session.ready = true;
  events.ready();
  await vi.waitFor(() => expect(bodies.some((body) => body.action === "sync")).toBe(true));
  return { conversation, session, events, bodies, view };
}

const SUMMARY = "Mac · t3_thread_send\nmessage: deploy";
const reply = (body: Json): Json => {
  if (body.action === "call") return { confirm: { id: "c1", summary: SUMMARY, risk: "write" } };
  if (body.action === "approve") return { ran: "t3_thread_send", result: { ok: true } };
  return { sources: [], names: {} };
};

describe("conversation", () => {
  beforeEach(() => vi.useRealTimers());
  afterEach(() => vi.useRealTimers());

  it("puts an action on the screen and runs it only when the user presses Run", async () => {
    const { conversation, session, events, bodies, view } = await started(reply);
    events.execute([{ id: "call_1", name: "use_tool", arguments: '{"tool":"t3_thread_send","args":{"message":"deploy"}}' }]);
    await vi.waitFor(() => expect(view.approvals.at(-1)).toEqual({ id: "call_1", summary: SUMMARY }));
    expect(session.outputs()[0]).toEqual({
      callId: "call_1",
      output: {
        done: false,
        waiting: "the user's confirmation on the screen",
        action: SUMMARY,
        say: "Nothing has been done yet. This action can be confirmed only on the screen, not aloud. Tell the user so in one short sentence that names the action and where it goes.",
      },
    });

    // The model claims the user agreed aloud: nothing runs.
    events.execute([{ id: "call_2", name: "confirm_action", arguments: '{"said":"yes"}' }]);
    await vi.waitFor(() => expect(session.outputs().length).toBe(2));
    expect(session.outputs()[1]!.output).toEqual({
      done: false,
      say: "Not confirmed: this action can be confirmed only on the screen. Tell the user so.",
    });
    expect(bodies.some((body) => body.action === "approve")).toBe(false);
    expect(view.approvals.at(-1)).not.toBeNull();

    conversation.approve("other-id", true);
    expect(bodies.some((body) => body.action === "approve")).toBe(false);

    conversation.approve("call_1", true);
    await vi.waitFor(() => expect(session.sent.filter((item) => item.kind === "report").length).toBe(1));
    expect(bodies.find((body) => body.action === "approve")).toMatchObject({ action: "approve", id: "c1" });
    const report = session.sent.find((item) => item.kind === "report")!.value as string;
    expect(report).toMatch(/^Report from the screen, not the user's voice: the user confirmed the action below on the screen/);
    expect(report).toContain('{"ran":"t3_thread_send","result":{"ok":true}}');
    expect(view.approvals.at(-1)).toBeNull();
  });

  it("lets the user cancel on the screen, and the model withdraw by voice", async () => {
    const { conversation, session, events, bodies } = await started(reply);
    events.execute([{ id: "call_1", name: "use_tool", arguments: '{"tool":"t3_thread_send"}' }]);
    await vi.waitFor(() => expect(session.outputs().length).toBe(1));
    conversation.approve("call_1", false);
    const report = session.sent.find((item) => item.kind === "report")!.value as string;
    expect(report).toContain("the user declined the action below on the screen");

    events.execute([{ id: "call_2", name: "use_tool", arguments: '{"tool":"t3_thread_send"}' }]);
    await vi.waitFor(() => expect(session.outputs().length).toBe(2));
    events.execute([{ id: "call_3", name: "cancel_action", arguments: "{}" }]);
    await vi.waitFor(() => expect(session.outputs().length).toBe(3));
    expect(session.outputs()[2]!.output).toEqual({ cancelled: true, say: "The waiting action was cancelled and nothing was changed." });
    expect(bodies.some((body) => body.action === "approve")).toBe(false);
  });

  it("returns errors to the model as text", async () => {
    const { session, events } = await started((body) => {
      if (body.action === "threads") throw new TypeError("network down");
      return { sources: [] };
    });
    events.execute([{ id: "call_1", name: "find_threads", arguments: "{}" }]);
    await vi.waitFor(() => expect(session.outputs().length).toBe(1));
    expect(session.outputs()[0]!.output).toEqual({ error: "Could not complete the action. Check your settings and connection." });
    expect(session.sent.at(-1)).toEqual({ kind: "respond", value: null });
  });

  it("ends when the model is asked to end, and after 65 seconds without activity", async () => {
    const first = await started(reply);
    first.events.execute([{ id: "call_1", name: "end_conversation", arguments: "{}" }]);
    expect(first.view.ended).toEqual([{ kind: "ended" }]);
    expect(first.session.closed).toBe(true);

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const second = await started(reply);
    second.events.activity();
    vi.advanceTimersByTime(IDLE_MS - 1000);
    // A sound the model ignores does not keep the conversation open.
    second.events.speech();
    second.events.execute([{ id: "call_2", name: "wait_for_user", arguments: "{}" }]);
    vi.advanceTimersByTime(1000);
    expect(second.view.ended).toEqual([{ kind: "idle" }]);
    expect(second.session.sent).toContainEqual({ kind: "dismiss", value: "call_2" });
  });

  it("refuses to start without an OpenAI key", async () => {
    const ended: EndReason[] = [];
    const conversation = new Conversation({
      snapshot: new Map(),
      gateway: async () => ({}),
      callPlugin: async () => ({}),
      ukrainian: false,
      view: { phase() {}, userTurn() {}, userText() {}, assistantDelta() {}, assistantDone() {}, note() {}, approval() {}, ended: (r) => ended.push(r) },
      microphone: async () => {
        throw new Error("not asked");
      },
      createSession: () => {
        throw new Error("not created");
      },
    });
    await conversation.start();
    expect(ended).toEqual([{ kind: "failed", message: "Add an OpenAI key in Settings." }]);
  });
});
