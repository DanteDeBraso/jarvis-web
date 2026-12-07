// One voice conversation with OpenAI Realtime over WebRTC, with the user's own API key.
//
// The page mints a short-lived client secret (POST /v1/realtime/client_secrets), sends its SDP offer
// with that secret (POST /v1/realtime/calls) and talks to the model over the "oai-events" data
// channel. The event handling follows the Android app's RealtimeSession, which uses the WebSocket
// API: there the app plays the audio and cuts it on an interruption itself, while over WebRTC the
// browser plays the remote track and the server truncates unplayed audio by itself.

import { clientSecretRequest, sessionConfig } from "./instructions.ts";
import { Replies, type End } from "./replies.ts";
import { WAIT, type Json } from "./tools.ts";

export const OPENAI_API = "https://api.openai.com/v1";
/** Starts the ids of the items the page adds, which tells their confirmations from the model's own items. */
const OWN = "jv_";

export interface ToolCall {
  id: string;
  name: string;
  arguments: string;
}

export interface RealtimeEvents {
  ready(): void;
  /** Something happened that keeps the conversation alive. */
  activity(): void;
  /** The user, or some sound, started to be heard. */
  speech(): void;
  /** A piece of the user's speech was committed; its transcript follows by `userText`. */
  userTurn(itemId: string): void;
  /** What the transcriber wrote for a piece of the user's speech; null when it failed. */
  userText(itemId: string, text: string | null): void;
  assistantDelta(itemId: string, delta: string): void;
  assistantDone(itemId: string, text: string): void;
  /** Whether the model's voice is playing. */
  speaking(on: boolean): void;
  execute(calls: ToolCall[]): void;
  failed(reason: RealtimeFailure): void;
}

/** Why a session failed, as a message key with its parameters for the UI. */
export type RealtimeFailure =
  | { key: "openai_http_error"; status: number }
  | { key: "openai_error"; code: string }
  | {
      key:
        | "openai_check_connection"
        | "voice_session_closed"
        | "openai_reply_failed"
        | "openai_connection_lost"
        | "voice_session_config_failed"
        | "openai_response_read_failed"
        | "microphone_open_failed";
    };

export class RealtimeError extends Error {
  readonly reason: RealtimeFailure;

  constructor(reason: RealtimeFailure) {
    super(reason.key);
    this.reason = reason;
  }
}

/** POST /v1/realtime/client_secrets with the user's key. Returns the secret's value. */
export async function mintClientSecret(fetcher: typeof fetch, apiKey: string, model: string): Promise<string> {
  let response: Response;
  try {
    response = await fetcher(`${OPENAI_API}/realtime/client_secrets`, {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify(clientSecretRequest(model)),
      credentials: "omit",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new RealtimeError({ key: "openai_check_connection" });
  }
  if (!response.ok) throw new RealtimeError({ key: "openai_http_error", status: response.status });
  const data: unknown = await response.json().catch(() => null);
  const value = typeof data === "object" && data !== null ? (data as Json).value : undefined;
  if (typeof value !== "string" || value === "") throw new RealtimeError({ key: "openai_response_read_failed" });
  return value;
}

/** POST /v1/realtime/calls: sends the SDP offer with the client secret and returns the SDP answer. */
export async function exchangeSdp(fetcher: typeof fetch, secret: string, offer: string): Promise<string> {
  let response: Response;
  try {
    response = await fetcher(`${OPENAI_API}/realtime/calls`, {
      method: "POST",
      headers: { Authorization: "Bearer " + secret, "Content-Type": "application/sdp" },
      body: offer,
      credentials: "omit",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new RealtimeError({ key: "openai_check_connection" });
  }
  if (!response.ok) throw new RealtimeError({ key: "openai_http_error", status: response.status });
  return response.text();
}

export interface RealtimeOptions {
  apiKey: string;
  model: string;
  tools: readonly unknown[];
  context: string;
  ukrainian: boolean;
  events: RealtimeEvents;
  /** Where the model's voice plays. */
  audio: HTMLAudioElement;
  fetcher?: typeof fetch;
}

export class RealtimeSession {
  private readonly options: RealtimeOptions;
  private readonly events: RealtimeEvents;
  private readonly replies = new Replies();
  private readonly calls: ToolCall[] = [];
  private pc: RTCPeerConnection | null = null;
  private channel: RTCDataChannel | null = null;
  private microphone: MediaStream | null = null;
  private closed = false;
  ready = false;
  /** Whether the settings fell back to the ones every Realtime model accepts, and then to ones without a transcriber. */
  private plain = false;
  private bare = false;
  /** The answer the model is producing. */
  private producing: string | null = null;
  private added = 0;
  /** Whether the answer in progress has said anything to the user. */
  private spoke = false;

  constructor(options: RealtimeOptions) {
    this.options = options;
    this.events = options.events;
  }

  /** Opens the microphone, mints a client secret and connects. Rejects with a RealtimeError. */
  async connect(microphone: MediaStream): Promise<void> {
    const fetcher = this.options.fetcher ?? ((input, init) => fetch(input, init));
    this.microphone = microphone;
    const track = microphone.getAudioTracks()[0];
    if (!track) throw new RealtimeError({ key: "microphone_open_failed" });
    // Silent until the session has its settings, as the app sends no audio before then.
    track.enabled = false;
    const secret = await mintClientSecret(fetcher, this.options.apiKey, this.options.model);
    if (this.closed) return;
    const pc = new RTCPeerConnection();
    this.pc = pc;
    pc.ontrack = (event) => {
      this.options.audio.srcObject = event.streams[0] ?? new MediaStream([event.track]);
      void this.options.audio.play().catch(() => undefined);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed") this.fail({ key: "openai_check_connection" });
    };
    pc.addTrack(track, microphone);
    const channel = pc.createDataChannel("oai-events");
    this.channel = channel;
    channel.onopen = () => {
      if (!this.configure()) this.fail({ key: "voice_session_config_failed" });
    };
    channel.onmessage = (message) => {
      let event: Json;
      try {
        event = JSON.parse(String(message.data)) as Json;
      } catch {
        this.fail({ key: "openai_response_read_failed" });
        return;
      }
      if (!this.closed) this.handle(event);
    };
    channel.onclose = () => this.fail({ key: "voice_session_closed" });
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const answer = await exchangeSdp(fetcher, secret, offer.sdp ?? "");
    if (this.closed) return;
    await pc.setRemoteDescription({ type: "answer", sdp: answer });
  }

  /** Sends the session's settings and reports whether they left the page. */
  private configure(): boolean {
    const session = sessionConfig({
      tools: this.options.tools,
      context: this.options.context,
      ukrainian: this.options.ukrainian,
      plain: this.plain,
      bare: this.bare,
    });
    return this.emit({ type: "session.update", session });
  }

  private handle(event: Json): void {
    const type = typeof event.type === "string" ? event.type : "";
    switch (type) {
      case "session.updated":
        if (!this.ready) {
          this.ready = true;
          this.microphone?.getAudioTracks().forEach((track) => (track.enabled = true));
          this.events.ready();
        }
        break;
      case "input_audio_buffer.speech_started":
        this.replies.userSpeaking(true);
        this.events.speech();
        break;
      case "input_audio_buffer.speech_stopped":
        this.replies.userSpeaking(false);
        this.events.activity();
        break;
      case "input_audio_buffer.committed":
        this.events.userTurn(str(event.item_id));
        break;
      case "conversation.item.input_audio_transcription.completed":
        this.events.userText(str(event.item_id), str(event.transcript));
        break;
      case "conversation.item.input_audio_transcription.failed":
        this.events.userText(str(event.item_id), null);
        break;
      case "response.created": {
        const response = event.response;
        this.producing = isObject(response) ? str(response.id) : "";
        this.replies.began();
        this.spoke = false;
        this.events.activity();
        break;
      }
      case "conversation.item.added": {
        const item = event.item;
        if (isObject(item) && str(item.id).startsWith(OWN)) this.replies.confirmed();
        break;
      }
      case "response.output_audio_transcript.delta":
        this.events.assistantDelta(str(event.item_id), str(event.delta));
        break;
      case "response.output_audio_transcript.done":
      case "response.output_text.done": {
        const said = typeof event.transcript === "string" ? event.transcript : str(event.text);
        this.spoke ||= said.trim() !== "";
        this.events.assistantDone(str(event.item_id), said);
        break;
      }
      case "response.function_call_arguments.done":
        this.calls.push({ id: str(event.call_id), name: str(event.name), arguments: str(event.arguments) });
        break;
      case "output_audio_buffer.started":
        this.events.speaking(true);
        break;
      case "output_audio_buffer.stopped":
      case "output_audio_buffer.cleared":
        this.events.speaking(false);
        break;
      case "response.done":
        this.responseDone(event);
        break;
      case "error":
        this.error(event);
        break;
      default:
        break;
    }
  }

  private responseDone(event: Json): void {
    this.producing = null;
    this.events.activity();
    const response = isObject(event.response) ? event.response : null;
    const status = response ? str(response.status) : "";
    if (status === "failed") {
      this.calls.length = 0;
      this.fail({ key: "openai_reply_failed" });
      return;
    }
    let end: End = status === "cancelled" ? "cut" : this.spoke ? "answered" : "silent";
    if (this.calls.length > 0) {
      const pending = this.calls.splice(0);
      if (status === "completed") {
        if (!pending.every((call) => call.name === WAIT)) end = "answered";
        this.events.execute(pending);
      }
    }
    if (!this.closed && this.replies.ended(end)) this.ask();
  }

  private error(event: Json): void {
    const error = isObject(event.error) ? event.error : null;
    let code = error ? str(error.code) : "";
    if (this.ready) {
      // The session stays open after a refusal. This one means a request for an answer met an
      // answer in progress, so it is made again afterwards.
      if (code === "conversation_already_has_active_response") this.replies.refused();
      else if (this.producing === null) this.replies.dropped();
      return;
    }
    // Settings a model refuses must not cost the conversation: the plain ones work everywhere,
    // and without a transcriber the only loss is the user's words in the transcript.
    if (!this.plain) {
      this.plain = true;
      if (this.configure()) return;
    } else if (!this.bare) {
      this.bare = true;
      if (this.configure()) return;
    }
    code = /^[a-zA-Z_0-9]{1,80}$/.test(code) ? ` (${code})` : "";
    this.fail({ key: "openai_error", code });
  }

  /** Returns a tool's result to the model. An answer is asked for with `respond`. */
  toolOutput(callId: string, output: Json): void {
    this.add({ type: "function_call_output", call_id: callId, output: JSON.stringify(output) });
  }

  /** Closes a call that asked for nothing, such as the model's choice to stay quiet. No answer follows. */
  dismiss(callId: string): void {
    this.emit({ type: "conversation.item.create", item: { type: "function_call_output", call_id: callId, output: "{}" } });
  }

  /** Tells the model something the page knows, such as what the user decided about a waiting action. */
  report(text: string): void {
    this.add({ type: "message", role: "system", content: [{ type: "input_text", text }] });
  }

  /** Tells the model something to keep in mind, such as the names in the user's work. No answer follows. */
  inform(text: string): void {
    this.emit({ type: "conversation.item.create", item: { type: "message", role: "system", content: [{ type: "input_text", text }] } });
  }

  /** Asks the model to answer what the page added, now or as soon as that will not collide. */
  respond(): void {
    if (this.replies.want()) this.ask();
  }

  private add(item: Json): void {
    item.id = OWN + ++this.added;
    if (this.emit({ type: "conversation.item.create", item })) this.replies.added();
  }

  private ask(): void {
    if (!this.emit({ type: "response.create" }) && !this.closed) this.fail({ key: "openai_connection_lost" });
  }

  private emit(event: Json): boolean {
    const channel = this.channel;
    if (this.closed || !channel || channel.readyState !== "open") return false;
    try {
      channel.send(JSON.stringify(event));
      return true;
    } catch {
      return false;
    }
  }

  private fail(reason: RealtimeFailure): void {
    if (this.closed) return;
    this.close();
    this.events.failed(reason);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    const channel = this.channel;
    if (channel) {
      channel.onclose = null;
      channel.onmessage = null;
      try {
        channel.close();
      } catch {
        // Already closed.
      }
    }
    this.pc?.close();
    this.microphone?.getTracks().forEach((track) => track.stop());
    this.options.audio.srcObject = null;
  }
}

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(value: unknown): string {
  return typeof value === "string" ? value : value === undefined || value === null ? "" : String(value);
}
