// Jarvis Web: sign in to Jarvis Cloud, edit the encrypted settings, and talk to Jarvis.

import "./styles.css";
import { h, uid } from "./dom.ts";
import { defaultLanguage, describe, language, setLanguage, t, type Language, type MessageKey } from "./i18n.ts";
import { authenticate, Vault, type Session } from "./lib/account.ts";
import { CloudClient, inviteRequired, registrationAllowed, type Connection } from "./lib/cloud.ts";
import { Conversation, webRtcSession, type Approval, type EndReason, type Phase } from "./lib/conversation.ts";
import { VaultFormatError } from "./lib/crypto.ts";
import { CloudError, UserError } from "./lib/errors.ts";
import { parseMachineLine } from "./lib/machine.ts";
import { callPlugin } from "./lib/tools.ts";
import {
  REALTIME_MODELS,
  VaultContentError,
  hosts,
  model,
  openAiKey,
  withMachine,
  withOpenAi,
  withoutMachine,
  withoutOpenAiKey,
  type Snapshot,
} from "./lib/vault.ts";

const SERVER_KEY = "jarvis.server";
const LANGUAGE_KEY = "jarvis.language";
const REPOSITORY = "https://github.com/DanteDeBraso/jarvis-web";

type View = "signin" | "talk" | "settings";

interface Line {
  id: string;
  who: "user" | "assistant" | "note";
  text: string;
  pending: boolean;
}

// Everything secret lives in these variables only: a reload forgets it.
const state = {
  view: "signin" as View,
  server: initialServer(),
  connection: null as Connection | null,
  connectionError: "",
  checking: false,
  register: false,
  busy: "",
  error: "",
  notice: "",
  session: null as Session | null,
  client: null as CloudClient | null,
  vault: null as Vault | null,
  conversation: null as Conversation | null,
  phase: "idle" as Phase,
  approval: null as Approval | null,
  lines: [] as Line[],
  talkMessage: "",
};

const root = document.getElementById("app")!;
const voice = document.createElement("audio");
voice.autoplay = true;
document.body.append(voice);

function initialServer(): string {
  try {
    const saved = localStorage.getItem(SERVER_KEY);
    if (saved) return saved;
  } catch {
    // Storage may be unavailable; the default works without it.
  }
  return import.meta.env.VITE_JARVIS_SERVER || location.origin;
}

function initialLanguage(): Language {
  try {
    const saved = localStorage.getItem(LANGUAGE_KEY);
    if (saved === "en" || saved === "uk") return saved;
  } catch {
    // Use the browser's language.
  }
  return defaultLanguage(navigator.languages?.length ? navigator.languages : [navigator.language]);
}

function remember(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Not remembered; nothing else depends on it.
  }
}

/** Whether Ukrainian is this page's language or one of the browser's, like the app's ukrainianSpeaker. */
function ukrainianSpeaker(): boolean {
  if (language() === "uk") return true;
  return (navigator.languages ?? [navigator.language]).some((tag) => tag.toLowerCase().split("-")[0] === "uk");
}

// Rendering.

function render(focusHeading = false): void {
  document.documentElement.lang = language();
  document.title = state.view === "signin" ? "Jarvis" : `Jarvis · ${t(state.view === "settings" ? "settings" : "talk")}`;
  const main =
    state.view === "signin" ? signInView() : state.view === "settings" && state.vault ? settingsView(state.vault.snapshot) : talkView();
  root.replaceChildren(header(), h("main", { id: "main", class: `view view-${state.view}` }, main), footer());
  if (focusHeading) root.querySelector<HTMLElement>("main h1, main h2")?.focus();
}

function navigate(view: View): void {
  state.view = view;
  state.error = "";
  state.notice = "";
  render(true);
}

function header(): HTMLElement {
  const signedIn = state.session !== null;
  return h(
    "header",
    { class: "top" },
    h("div", { class: "brand" }, h("span", { class: "logo", "aria-hidden": "true" }), h("span", { class: "name" }, "Jarvis")),
    h(
      "nav",
      { class: "actions", "aria-label": "Jarvis" },
      signedIn && state.view === "talk" && button(t("settings"), () => void openSettings(), "ghost"),
      signedIn && state.view === "settings" && button(t("back"), () => navigate("talk"), "ghost"),
      signedIn && button(t("signout"), () => void signOut(), "ghost"),
      h(
        "button",
        {
          type: "button",
          class: "ghost",
          lang: language() === "en" ? "uk" : "en",
          "aria-label": t("language_label") + ": " + t("language_switch"),
          onclick: () => {
            const next: Language = language() === "en" ? "uk" : "en";
            setLanguage(next);
            remember(LANGUAGE_KEY, next);
            render();
          },
        },
        t("language_switch"),
      ),
    ),
  );
}

function footer(): HTMLElement {
  return h(
    "footer",
    { class: "bottom" },
    h("a", { href: REPOSITORY, rel: "noopener noreferrer", target: "_blank" }, t("source_code")),
    " · MIT OR Apache-2.0",
  );
}

function button(label: string, onclick: () => void, kind = "", extra: Record<string, string | boolean> = {}): HTMLButtonElement {
  return h("button", { type: "button", class: kind, onclick, ...extra }, label);
}

function messages(): HTMLElement {
  return h(
    "div",
    { class: "messages" },
    h("p", { class: "error", role: "alert" }, state.error),
    h("p", { class: "notice", role: "status" }, state.busy || state.notice),
  );
}

interface Field {
  wrapper: HTMLElement;
  input: HTMLInputElement;
}

function field(label: string, attributes: Record<string, string | boolean>, hint?: string): Field {
  const id = uid("field");
  const hintId = hint ? uid("hint") : undefined;
  const input = h("input", { id, ...attributes, "aria-describedby": hintId });
  return {
    input,
    wrapper: h("div", { class: "field" }, h("label", { for: id }, label), input, hint ? h("p", { class: "hint", id: hintId }, hint) : null),
  };
}

// Sign in.

interface SignInParts {
  heading: HTMLElement;
  status: HTMLElement;
  password: HTMLInputElement;
  invite: HTMLElement;
  submit: HTMLButtonElement;
  toggle: HTMLButtonElement;
  error: HTMLElement;
  notice: HTMLElement;
}

let signInParts: SignInParts | null = null;

function signInView(): HTMLElement {
  const server = field(t("server_address"), {
    type: "url",
    inputmode: "url",
    autocomplete: "url",
    spellcheck: "false",
    value: state.server,
    required: true,
  });
  server.input.addEventListener("change", () => {
    state.server = server.input.value;
    void checkServer();
  });
  const email = field(t("email"), { type: "email", autocomplete: "username", inputmode: "email", spellcheck: "false", required: true });
  const password = field(t("password"), { type: "password", minlength: "12", maxlength: "256", required: true });
  const showId = uid("show");
  const show = h("input", { type: "checkbox", id: showId });
  show.addEventListener("change", () => (password.input.type = show.checked ? "text" : "password"));
  const invite = field(t("invite"), { type: "text", autocomplete: "off", spellcheck: "false" }, t("registration_invite"));
  const parts: SignInParts = {
    heading: h("h1", { tabindex: "-1" }),
    status: h("p", { class: "hint", "aria-live": "polite" }),
    password: password.input,
    invite: invite.wrapper,
    submit: h("button", { type: "submit", class: "primary" }),
    toggle: button("", () => {
      state.register = !state.register;
      state.error = "";
      updateSignIn();
    }, "link"),
    error: h("p", { class: "error", role: "alert" }),
    notice: h("p", { class: "notice", role: "status" }),
  };
  signInParts = parts;
  const form = h(
    "form",
    {
      class: "card",
      novalidate: true,
      onsubmit: (event: Event) => {
        event.preventDefault();
        const register = registering();
        void signIn(server.input.value, email.input.value, password.input.value, register && inviteShown() ? invite.input.value : "", register);
      },
    },
    parts.heading,
    h("p", { class: "lead" }, t("app_tagline")),
    server.wrapper,
    parts.status,
    email.wrapper,
    password.wrapper,
    h("div", { class: "check" }, show, h("label", { for: showId }, t("show_password"))),
    invite.wrapper,
    parts.submit,
    parts.toggle,
    h("div", { class: "messages" }, parts.error, parts.notice),
    h("p", { class: "hint" }, t("password_note")),
  );
  updateSignIn();
  return form;
}

function registering(): boolean {
  const connection = state.connection;
  return state.register && (!connection || registrationAllowed(connection.registration));
}

function inviteShown(): boolean {
  return registering() && (!state.connection || inviteRequired(state.connection.registration));
}

/** Updates the sign-in form in place, so nothing the user typed is lost. */
function updateSignIn(): void {
  const parts = signInParts;
  if (state.view !== "signin" || !parts) return;
  const connection = state.connection;
  const register = registering();
  parts.heading.textContent = t(register ? "register_title" : "signin_title");
  parts.status.textContent = state.checking
    ? t("server_checking")
    : state.connectionError || (connection ? t(`registration_${connection.registration}` as MessageKey) : "");
  parts.status.className = state.connectionError && !state.checking ? "hint error-text" : "hint";
  parts.password.autocomplete = register ? "new-password" : "current-password";
  parts.invite.hidden = !inviteShown();
  parts.submit.textContent = t(register ? "create_account" : "signin");
  parts.submit.disabled = state.busy !== "";
  parts.toggle.textContent = t(register ? "have_account" : "create_account");
  parts.toggle.hidden = !(!connection || registrationAllowed(connection.registration));
  parts.error.textContent = state.error;
  parts.notice.textContent = state.busy || state.notice;
}

async function checkServer(): Promise<Connection | null> {
  state.checking = true;
  state.connectionError = "";
  state.connection = null;
  updateSignIn();
  try {
    const client = new CloudClient(state.server);
    const connection = await client.connection();
    state.connection = connection;
    state.client = client;
    remember(SERVER_KEY, connection.origin);
    return connection;
  } catch (error) {
    state.connectionError = describe(error, "cloud_connect_failed");
    return null;
  } finally {
    state.checking = false;
    updateSignIn();
  }
}

async function signIn(server: string, email: string, password: string, invite: string, register: boolean): Promise<void> {
  if (state.busy) return;
  state.error = "";
  state.server = server;
  let connection = state.connection;
  if (!connection || !state.client || connection.origin !== safeOrigin(server)) connection = await checkServer();
  const client = state.client;
  if (!connection || !client) {
    state.error = state.connectionError || t("cloud_connect_failed");
    updateSignIn();
    return;
  }
  state.busy = t("deriving");
  updateSignIn();
  let session: Session | null = null;
  try {
    session = await authenticate(client, connection, email, password, invite, register);
    state.busy = t("opening_vault");
    updateSignIn();
    const vault = await Vault.load(client, session);
    state.session = session;
    state.vault = vault;
    state.busy = "";
    state.register = false;
    state.lines = [];
    state.talkMessage = "";
    navigate("talk");
  } catch (error) {
    state.busy = "";
    state.error = vaultError(error, "cloud_connect_failed");
    updateSignIn();
    // Signed in but the vault did not open: do not leave the session behind.
    if (session) await client.logout(session.token).catch(() => undefined);
  }
}

function safeOrigin(address: string): string {
  try {
    return new CloudClient(address).origin;
  } catch {
    return "";
  }
}

/** A message for a failed vault read or write, as the app words them. */
function vaultError(error: unknown, fallback: MessageKey): string {
  if (error instanceof UserError || error instanceof CloudError) return describe(error, fallback);
  if (error instanceof DOMException && error.name === "OperationError") return t("cloud_vault_open_failed");
  if (error instanceof VaultFormatError) return t("cloud_vault_open_failed");
  if (error instanceof VaultContentError) return t("cloud_vault_read_failed");
  return t(fallback);
}

async function signOut(): Promise<void> {
  state.conversation?.hangUp();
  const session = state.session;
  const client = state.client;
  state.session = null;
  state.vault = null;
  state.conversation = null;
  state.approval = null;
  state.lines = [];
  state.talkMessage = "";
  navigate("signin");
  if (session && client) await client.logout(session.token).catch(() => undefined);
}

/** A request the server refused for an expired session ends the session here too. */
function expired(error: unknown): boolean {
  if (!(error instanceof CloudError) || error.status !== 401) return false;
  void signOut().then(() => {
    state.error = t("cloud_session_expired");
    render();
  });
  return true;
}

// Talk.

function phaseLabel(phase: Phase): string {
  return t(`phase_${phase}` as MessageKey);
}

let transcriptList: HTMLOListElement | null = null;
let statusText: HTMLElement | null = null;
let talkButton: HTMLButtonElement | null = null;
let approvalSlot: HTMLElement | null = null;
let talkNote: HTMLElement | null = null;

function talkView(): HTMLElement {
  const active = state.conversation?.isActive ?? false;
  statusText = h("span", { class: "phase-text" }, phaseLabel(state.phase));
  talkButton = h(
    "button",
    { type: "button", class: `talk-button phase-${state.phase}`, "aria-pressed": active ? "true" : "false", onclick: () => void toggleTalk() },
    h("span", { class: "talk-ring", "aria-hidden": "true" }),
    h("span", { class: "talk-label" }, active ? t("hang_up") : t("talk")),
  );
  approvalSlot = h("div", { class: "approval-slot" });
  talkNote = h("p", { class: "talk-note", role: "status" }, state.talkMessage);
  transcriptList = h("ol", { class: "transcript", role: "log", "aria-label": t("transcript") });
  for (const line of state.lines) transcriptList.append(lineElement(line));
  const section = h(
    "section",
    { class: "talk", "aria-labelledby": "talk-heading" },
    h("h1", { id: "talk-heading", class: "visually-hidden", tabindex: "-1" }, t("talk")),
    h("p", { class: "signed-in" }, t("signed_in_as", state.session?.email ?? "")),
    h("div", { class: `status phase-${state.phase}`, role: "status", "aria-live": "polite" }, h("span", { class: "dot", "aria-hidden": "true" }), statusText),
    talkButton,
    talkNote,
  );
  renderApproval();
  return h(
    "div",
    { class: "talk-layout" },
    section,
    approvalSlot,
    h(
      "section",
      { class: "card transcript-card", "aria-labelledby": "transcript-heading" },
      h("h2", { id: "transcript-heading" }, t("transcript")),
      state.lines.length === 0 ? h("p", { class: "hint empty" }, t("transcript_empty")) : null,
      transcriptList,
    ),
  );
}

function updateTalk(): void {
  if (state.view !== "talk" || !talkButton || !statusText) return;
  const active = state.conversation?.isActive ?? false;
  statusText.textContent = phaseLabel(state.phase);
  statusText.parentElement!.className = `status phase-${state.phase}`;
  talkButton.className = `talk-button phase-${state.phase}`;
  talkButton.setAttribute("aria-pressed", active ? "true" : "false");
  talkButton.querySelector(".talk-label")!.textContent = active ? t("hang_up") : t("talk");
  if (talkNote) talkNote.textContent = state.talkMessage;
}

function renderApproval(): void {
  if (!approvalSlot) return;
  const approval = state.approval;
  if (!approval) {
    approvalSlot.replaceChildren();
    return;
  }
  const decide = (yes: boolean) => {
    state.conversation?.approve(approval.id, yes);
    talkButton?.focus();
  };
  const card = h(
    "section",
    { class: "card approval", role: "region", "aria-labelledby": "approval-heading", "aria-describedby": "approval-summary", tabindex: "-1" },
    h("h2", { id: "approval-heading" }, t("confirm_action")),
    h("p", { class: "hint" }, t("confirm_explain")),
    h("pre", { id: "approval-summary", class: "summary" }, approval.summary),
    h("div", { class: "row" }, button(t("run_action"), () => decide(true), "primary"), button(t("cancel"), () => decide(false))),
  );
  approvalSlot.replaceChildren(card);
  // A new card is announced and focused, but Run never is: pressing it stays a deliberate step.
  if (focusedApproval !== approval.id) card.focus();
  focusedApproval = approval.id;
}

let focusedApproval = "";

function lineElement(line: Line): HTMLLIElement {
  const who = line.who === "user" ? t("you") : line.who === "assistant" ? t("jarvis") : "";
  return h(
    "li",
    { class: `line line-${line.who}`, "data-id": line.id, "aria-busy": line.pending ? "true" : "false" },
    who ? h("span", { class: "who" }, who) : null,
    h("p", { class: "text" }, line.text || (line.pending ? "…" : "")),
  );
}

function upsertLine(id: string, who: Line["who"], change: (line: Line) => void): void {
  let line = state.lines.find((item) => item.id === id && item.who === who);
  const created = !line;
  if (!line) {
    line = { id, who, text: "", pending: true };
    state.lines.push(line);
  }
  change(line);
  if (state.view !== "talk" || !transcriptList) return;
  if (line.who !== "note" && !line.pending && line.text.trim() === "") {
    state.lines = state.lines.filter((item) => item !== line);
    transcriptList.querySelector(`li[data-id="${CSS.escape(id)}"].line-${who}`)?.remove();
    return;
  }
  transcriptList.parentElement?.querySelector(".empty")?.remove();
  const nearBottom = transcriptList.scrollHeight - transcriptList.scrollTop - transcriptList.clientHeight < 80;
  const existing = created ? null : transcriptList.querySelector(`li[data-id="${CSS.escape(id)}"].line-${who}`);
  if (existing) {
    // Updated in place: the log announces a line once, when it stops being busy.
    existing.setAttribute("aria-busy", line.pending ? "true" : "false");
    existing.querySelector(".text")!.textContent = line.text || (line.pending ? "…" : "");
  } else {
    transcriptList.append(lineElement(line));
  }
  if (nearBottom) transcriptList.scrollTop = transcriptList.scrollHeight;
}

let notes = 0;

/** Drops the placeholders of speech that was never written down once a conversation is over. */
function finishTranscript(): void {
  state.lines = state.lines.filter((line) => line.who === "note" || line.text.trim() !== "");
  state.lines.forEach((line) => (line.pending = false));
  if (state.view === "talk" && transcriptList) transcriptList.replaceChildren(...state.lines.map(lineElement));
}

let starting = false;

async function toggleTalk(): Promise<void> {
  const current = state.conversation;
  if (current?.isActive) {
    current.hangUp();
    return;
  }
  if (starting) return;
  starting = true;
  try {
    await startTalk();
  } finally {
    starting = false;
  }
}

async function startTalk(): Promise<void> {
  const session = state.session;
  const client = state.client;
  const vault = state.vault;
  if (!session || !client || !vault) return;
  if (typeof RTCPeerConnection === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    state.talkMessage = t("webrtc_unsupported");
    updateTalk();
    return;
  }
  state.talkMessage = "";
  state.phase = "connecting";
  updateTalk();
  // Settings saved on another device since are used for this conversation.
  let snapshot: Snapshot = vault.snapshot;
  try {
    snapshot = await vault.refresh();
  } catch (error) {
    if (expired(error)) return;
  }
  if (state.session !== session) return;
  const conversation = new Conversation({
    snapshot,
    gateway: (body) => client.tools(session.token, body),
    callPlugin: (plugin, input) => callPlugin(plugin, input),
    ukrainian: ukrainianSpeaker(),
    microphone: () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }),
    createSession: webRtcSession(voice),
    view: {
      phase: (phase) => {
        state.phase = phase;
        updateTalk();
      },
      userTurn: (id) => upsertLine(id, "user", () => undefined),
      userText: (id, text) =>
        upsertLine(id, "user", (line) => {
          line.text = text === null ? t("not_transcribed") : text.trim();
          line.pending = false;
        }),
      assistantDelta: (id, delta) => upsertLine(id, "assistant", (line) => (line.text += delta)),
      assistantDone: (id, text) =>
        upsertLine(id, "assistant", (line) => {
          line.text = text.trim() || line.text;
          line.pending = false;
        }),
      note: (text) =>
        upsertLine(`note-${++notes}`, "note", (line) => {
          line.text = text;
          line.pending = false;
        }),
      approval: (approval) => {
        state.approval = approval;
        if (state.view === "talk") renderApproval();
      },
      ended: (reason: EndReason) => {
        if (state.conversation === conversation) state.conversation = null;
        state.talkMessage =
          reason.kind === "failed" ? reason.message : reason.kind === "idle" ? t("ended_idle") : t("ended");
        finishTranscript();
        updateTalk();
      },
    },
  });
  state.conversation = conversation;
  updateTalk();
  const started = conversation.start();
  starting = false;
  await started;
}

// Settings.

async function openSettings(): Promise<void> {
  navigate("settings");
  const vault = state.vault;
  if (!vault) return;
  try {
    const before = vault.revision;
    await vault.refresh();
    if (vault.revision !== before && state.view === "settings") render();
  } catch (error) {
    expired(error);
  }
}

/** Saves an edit; a conversation in progress ends, as in the app, since its settings changed. */
async function save(edit: (snapshot: Snapshot) => Snapshot, done: MessageKey | (() => string)): Promise<boolean> {
  const vault = state.vault;
  if (!vault) return false;
  state.error = "";
  state.notice = "";
  state.busy = t("saving");
  render();
  try {
    await vault.save(edit);
    state.conversation?.hangUp();
    state.busy = "";
    state.notice = typeof done === "function" ? done() : t(done);
    render();
    return true;
  } catch (error) {
    state.busy = "";
    if (expired(error)) return false;
    state.error = vaultError(error, "cloud_connect_failed");
    render();
    return false;
  }
}

function settingsView(snapshot: Snapshot): HTMLElement {
  return h(
    "div",
    { class: "settings" },
    h("h1", { tabindex: "-1" }, t("settings")),
    messages(),
    openAiSection(snapshot),
    machinesSection(snapshot),
    keptNote(snapshot),
  );
}

function openAiSection(snapshot: Snapshot): HTMLElement {
  const hasKey = openAiKey(snapshot) !== "";
  const key = field(
    t("openai_key"),
    { type: "password", autocomplete: "off", spellcheck: "false", placeholder: hasKey ? t("openai_key_saved") : "" },
    t("openai_key_note"),
  );
  const current = model(snapshot);
  const choices: string[] = [...REALTIME_MODELS];
  if (!choices.includes(current)) choices.push(current);
  const selectId = uid("model");
  const select = h("select", { id: selectId }, ...choices.map((value) => h("option", { value, selected: value === current }, value)));
  const busy = state.busy !== "";
  return h(
    "section",
    { class: "card", "aria-labelledby": "openai-heading" },
    h("h2", { id: "openai-heading" }, t("openai_section")),
    h(
      "form",
      {
        onsubmit: (event: Event) => {
          event.preventDefault();
          const typed = key.input.value;
          const selected = select.value;
          void save((current) => withOpenAi(current, selected, typed), "openai_settings_saved");
        },
      },
      key.wrapper,
      h("div", { class: "field" }, h("label", { for: selectId }, t("realtime_model")), select),
      h(
        "div",
        { class: "row" },
        h("button", { type: "submit", class: "primary", disabled: busy }, t("save")),
        hasKey && button(t("openai_remove_key"), () => void save(withoutOpenAiKey, "openai_key_removed"), "", { disabled: busy }),
      ),
    ),
  );
}

function machinesSection(snapshot: Snapshot): HTMLElement {
  const machines = hosts(snapshot);
  const list = h(
    "ul",
    { class: "machines" },
    ...machines.map((host) =>
      h(
        "li",
        {},
        h(
          "div",
          { class: "machine" },
          h("strong", {}, host.name),
          h("span", { class: "hint" }, host.url),
          h("span", { class: "badge" }, t(!host.tools ? "t3_needs_reconnect" : host.write ? "t3_read_send" : "t3_read_only")),
        ),
        button(t("remove"), () => {
          if (!window.confirm(t("delete_named", host.name))) return;
          void save((current) => withoutMachine(current, host.id), "machine_removed");
        }, "", { "aria-label": `${t("remove")}: ${host.name}` }),
      ),
    ),
  );
  if (machines.length === 0) list.append(h("li", { class: "hint" }, t("settings_none_configured")));

  const name = field(t("t3_machine_name"), { type: "text", autocomplete: "off", maxlength: "40", required: true });
  const lineId = uid("line");
  const lineHint = uid("hint");
  const lineError = uid("error");
  const line = h("textarea", {
    id: lineId,
    rows: "3",
    autocomplete: "off",
    autocapitalize: "off",
    spellcheck: "false",
    required: true,
    "aria-describedby": `${lineHint} ${lineError}`,
  });
  const lineErrorText = h("p", { class: "error-text", id: lineError, role: "alert" });
  const submit = h("button", { type: "submit", class: "primary", disabled: state.busy !== "" }, t("connect"));
  const form = h(
    "form",
    {
      class: "connect",
      novalidate: true,
      onsubmit: (event: Event) => {
        event.preventDefault();
        void connectMachine(name.input, line, lineErrorText, submit);
      },
    },
    h("h3", {}, t("t3_connect_machine")),
    name.wrapper,
    h(
      "div",
      { class: "field" },
      h("label", { for: lineId }, t("t3_connection_line")),
      line,
      h("p", { class: "hint", id: lineHint }, t("t3_line_hint")),
      lineErrorText,
    ),
    submit,
  );
  return h("section", { class: "card", "aria-labelledby": "machines-heading" }, h("h2", { id: "machines-heading" }, t("t3_machines")), list, form);
}

/** Connects a machine as the app does: the server lists its tools first, so a wrong line fails before it is saved. */
async function connectMachine(nameInput: HTMLInputElement, lineInput: HTMLTextAreaElement, errorText: HTMLElement, submit: HTMLButtonElement): Promise<void> {
  const vault = state.vault;
  const session = state.session;
  const client = state.client;
  if (!vault || !session || !client) return;
  errorText.textContent = "";
  let parsed;
  try {
    parsed = parseMachineLine(lineInput.value);
  } catch (error) {
    errorText.textContent = describe(error, "t3_line_invalid");
    lineInput.focus();
    return;
  }
  const name = nameInput.value.trim();
  const problem = name === ""
    ? t("t3_enter_machine_name")
    : [...name].length > 40
      ? t("t3_machine_name_long")
      : hosts(vault.snapshot).some((host) => host.name.toLowerCase() === name.toLowerCase() && host.url !== parsed.url)
        ? t("t3_duplicate_machine_name")
        : "";
  if (problem) {
    errorText.textContent = problem;
    nameInput.focus();
    return;
  }
  submit.disabled = true;
  submit.textContent = t("connecting");
  let tools = 0;
  try {
    const reply = await client.tools(session.token, {
      action: "sync",
      sources: [{ id: "new", name, url: parsed.url, token: parsed.toolsToken }],
    });
    const sources = Array.isArray(reply.sources) ? reply.sources : [];
    const listed = sources[0] as Record<string, unknown> | undefined;
    if (!listed || "error" in listed) throw new UserError("t3_connection_failed");
    tools = typeof listed.tools === "number" ? listed.tools : 0;
  } catch (error) {
    submit.disabled = false;
    submit.textContent = t("connect");
    if (expired(error)) return;
    errorText.textContent = describe(error, "t3_connection_failed");
    return;
  }
  await save((current) => withMachine(current, name, parsed), () => t("t3_machine_tools", tools));
}

function keptNote(snapshot: Snapshot): HTMLElement | null {
  const others = [...snapshot.keys()].filter((key) => key !== "model" && key !== "openai" && !key.startsWith("host.")).length;
  return others > 0 ? h("p", { class: "hint kept" }, t("kept_entries", others)) : null;
}

// Start.

setLanguage(initialLanguage());
render();
void checkServer();
