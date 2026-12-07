import { describe, expect, it } from "vitest";
import { Replies } from "../src/lib/replies.ts";

// RepliesTest from the Android app.
describe("Replies", () => {
  it("answers a tool result at once when nobody is talking", () => {
    const replies = new Replies();
    replies.added();
    expect(replies.want()).toBe(true);
    // The answer it asked for covers the result, so nothing more is owed when it ends.
    replies.confirmed();
    replies.began();
    expect(replies.ended("answered")).toBe(false);
  });

  it("answers a result that arrives while Jarvis speaks when he finishes", () => {
    const replies = new Replies();
    replies.began();
    replies.added();
    expect(replies.want()).toBe(false);
    replies.confirmed();
    expect(replies.ended("answered")).toBe(true);
  });

  it("leaves a result that arrives while the user speaks to the answer their words get", () => {
    const replies = new Replies();
    replies.userSpeaking(true);
    replies.added();
    expect(replies.want()).toBe(false);
    replies.confirmed();
    replies.userSpeaking(false);
    replies.began();
    expect(replies.ended("answered")).toBe(false);
  });

  it("makes a request the model refused again after the answer that blocked it", () => {
    const replies = new Replies();
    replies.added();
    // The page asks in the instant the server starts answering the user's speech by itself.
    expect(replies.want()).toBe(true);
    replies.began();
    replies.confirmed();
    replies.refused();
    expect(replies.ended("answered")).toBe(true);
  });

  it("does not take silence over a tool result for its answer", () => {
    const replies = new Replies();
    // A noise while the tool ran: the model answers the noise with silence, and the result is still unsaid.
    replies.userSpeaking(true);
    replies.added();
    expect(replies.want()).toBe(false);
    replies.confirmed();
    replies.userSpeaking(false);
    replies.began();
    expect(replies.ended("silent")).toBe(true);
    // If the model stays silent even when the page asks, that stands.
    replies.began();
    expect(replies.ended("silent")).toBe(false);
  });

  it("asks again for an answer cut short by a sound without words", () => {
    const replies = new Replies();
    replies.began();
    replies.userSpeaking(true);
    expect(replies.ended("cut")).toBe(false);
    replies.userSpeaking(false);
    replies.began();
    expect(replies.ended("silent")).toBe(true);
  });

  it("does not repeat an answer cut short by the user's words", () => {
    const replies = new Replies();
    replies.began();
    replies.userSpeaking(true);
    expect(replies.ended("cut")).toBe(false);
    replies.userSpeaking(false);
    replies.began();
    expect(replies.ended("answered")).toBe(false);
    // A later silence over a stray sound has nothing left to bring back.
    replies.began();
    expect(replies.ended("silent")).toBe(false);
  });
});
