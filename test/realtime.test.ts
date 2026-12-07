import { describe, expect, it } from "vitest";
import { INSTRUCTIONS, UKRAINIAN, clientSecretRequest, sessionConfig } from "../src/lib/instructions.ts";
import { RealtimeError, exchangeSdp, mintClientSecret } from "../src/lib/realtime.ts";

function recorder(response: Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return response;
  }) as unknown as typeof fetch;
  return { calls, fetcher };
}

describe("OpenAI Realtime over WebRTC", () => {
  it("mints a short-lived client secret for the chosen model with the user's key", async () => {
    const { calls, fetcher } = recorder(Response.json({ value: "ek_123", expires_at: 1, session: {} }));
    expect(await mintClientSecret(fetcher, "sk-user", "gpt-realtime-2.1-mini")).toBe("ek_123");
    expect(calls[0]!.url).toBe("https://api.openai.com/v1/realtime/client_secrets");
    expect(calls[0]!.init.method).toBe("POST");
    expect(calls[0]!.init.headers).toEqual({ Authorization: "Bearer sk-user", "Content-Type": "application/json" });
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      expires_after: { anchor: "created_at", seconds: 60 },
      session: { type: "realtime", model: "gpt-realtime-2.1-mini", audio: { output: { voice: "marin" } } },
    });
    expect(clientSecretRequest("m")).toMatchObject({ session: { model: "m" } });
  });

  it("reports a refused key with its status", async () => {
    const { fetcher } = recorder(new Response("{}", { status: 401 }));
    await expect(mintClientSecret(fetcher, "sk-bad", "m")).rejects.toEqual(new RealtimeError({ key: "openai_http_error", status: 401 }));
  });

  it("sends the SDP offer with the client secret and returns the answer", async () => {
    const { calls, fetcher } = recorder(new Response("v=0 answer"));
    expect(await exchangeSdp(fetcher, "ek_123", "v=0 offer")).toBe("v=0 answer");
    expect(calls[0]!.url).toBe("https://api.openai.com/v1/realtime/calls");
    expect(calls[0]!.init.headers).toEqual({ Authorization: "Bearer ek_123", "Content-Type": "application/sdp" });
    expect(calls[0]!.init.body).toBe("v=0 offer");
  });

  it("configures the session as the app does", () => {
    const tools = [{ type: "function", name: "wait_for_user" }];
    expect(sessionConfig({ tools, context: "Connected T3 Code machines: Mac (read only).", ukrainian: true, plain: false, bare: false })).toEqual({
      type: "realtime",
      instructions: INSTRUCTIONS + " " + UKRAINIAN + " Connected T3 Code machines: Mac (read only).",
      output_modalities: ["audio"],
      audio: {
        input: {
          turn_detection: { type: "semantic_vad", eagerness: "medium", create_response: true, interrupt_response: true },
          noise_reduction: { type: "far_field" },
          transcription: { model: "gpt-4o-mini-transcribe", language: "uk" },
        },
        output: { voice: "marin" },
      },
      tools,
    });
  });

  it("falls back to settings every model accepts, then to no transcriber", () => {
    const plain = sessionConfig({ tools: [], context: "", ukrainian: true, plain: true, bare: false });
    expect(plain.audio).toEqual({
      input: {
        turn_detection: { type: "server_vad", create_response: true, interrupt_response: true, silence_duration_ms: 550 },
        transcription: { model: "gpt-4o-mini-transcribe" },
      },
      output: { voice: "marin" },
    });
    const bare = sessionConfig({ tools: [], context: "", ukrainian: false, plain: true, bare: true });
    expect(bare.instructions).toBe(INSTRUCTIONS);
    expect((bare.audio as { input: object }).input).not.toHaveProperty("transcription");
  });

  it("never tells the model it can confirm an action", () => {
    expect(INSTRUCTIONS).not.toContain("confirm_action");
    expect(INSTRUCTIONS).toContain("Only the user can confirm it, with the Run button on the screen");
    expect(INSTRUCTIONS).not.toMatch(/phone/);
  });
});
