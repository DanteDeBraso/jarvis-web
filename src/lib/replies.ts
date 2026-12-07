// Decides when the page must ask the voice model to speak (a port of the Android app's Replies).
//
// The model answers the user's speech by itself. What the page adds to the conversation (a tool's
// result, a report about a confirmation) is answered only when the page asks. The model refuses a
// request made while it is already answering, and one made while the user speaks would talk over
// them, so such a request waits. It is dropped when an answer that began later has already taken
// the addition into account.
//
// An answer can also end without telling the user anything: a sound cut it short, or the model took
// the latest sound for noise and chose silence. What that answer was meant to say is then asked for
// again, once.

/** How an answer ended: with words or tool calls, cut short by a sound, or with the model's chosen silence. */
export type End = "answered" | "cut" | "silent";

export class Replies {
  private answering = false;
  private speaking = false;
  private wanted = false;
  /** Additions the server has not confirmed yet. */
  private sent = 0;
  /** Whether a confirmed addition has had no answer begin after it. */
  private unanswered = false;
  /** Whether the page asked for the answer that is about to begin, or for the one in progress. */
  private asked = false;
  private own = false;
  /** Whether the answer in progress took over an addition that had no answer yet. */
  private covering = false;
  /** Whether an answer was cut short and nothing has been said since. */
  private cutShort = false;
  /** Whether the next request stands even with nothing of the page's left to answer. */
  private resume = false;

  /** The page added something that needs an answer. */
  added(): void {
    this.sent++;
  }

  /** The server confirmed such an addition. */
  confirmed(): void {
    if (this.sent > 0) this.sent--;
    this.unanswered = true;
  }

  /** The page wants its additions answered. Returns whether to ask the model now. */
  want(): boolean {
    this.wanted = true;
    return this.due();
  }

  userSpeaking(speaking: boolean): void {
    this.speaking = speaking;
  }

  /** An answer began. Returns whether the page asked for it; otherwise the model answers the user's speech. */
  began(): boolean {
    this.answering = true;
    this.own = this.asked;
    this.asked = false;
    this.covering = this.unanswered;
    this.unanswered = false;
    return this.own;
  }

  /** The answer in progress ended. Returns whether to ask the model now. */
  ended(end: End): boolean {
    this.answering = false;
    if (end === "cut") {
      this.unanswered ||= this.covering;
      this.cutShort = true;
    } else {
      // Silence in reply to the page's own request stands; asking again would never end.
      if (end === "silent" && !this.own && (this.cutShort || this.covering)) {
        this.unanswered ||= this.covering;
        this.wanted = true;
        this.resume = true;
      }
      this.cutShort = false;
    }
    this.own = false;
    this.covering = false;
    return this.due();
  }

  /** The model refused a request because another answer was in progress, so the request is owed again. */
  refused(): void {
    this.answering = true;
    this.wanted = true;
    this.asked = false;
    this.own = false;
  }

  /** A request for an answer came to nothing and no answer is in progress. */
  dropped(): void {
    this.answering = false;
    this.asked = false;
  }

  private due(): boolean {
    if (!this.wanted || this.answering || this.speaking) return false;
    this.wanted = false;
    const needed = this.resume || this.unanswered || this.sent > 0;
    this.resume = false;
    if (!needed) return false;
    this.answering = true;
    this.asked = true;
    return true;
  }
}
