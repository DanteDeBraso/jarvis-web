// UI text in English and Ukrainian. Many strings follow the Android app's translations.

import { CloudError, HttpFailure, UserError } from "./lib/errors.ts";

const en = {
  app_tagline: "Voice assistant for Jarvis Cloud",
  language_switch: "Українська",
  language_label: "Мова / Language",
  source_code: "Source code",

  server_address: "Jarvis server address",
  server_checking: "Checking the server…",
  server_change: "Change",
  registration_open: "Anyone can create an account on this server.",
  registration_invite: "This server accepts new users by invitation.",
  registration_closed: "Registration is disabled on this server. Sign in with an existing account.",
  registration_unknown: "This server did not say whether it accepts new accounts.",
  signin: "Sign in",
  signin_title: "Sign in to Jarvis",
  register_title: "Create a Jarvis account",
  create_account: "Create account",
  have_account: "I already have an account",
  signout: "Sign out",
  email: "Email address",
  password: "Password (at least 12 characters)",
  show_password: "Show password",
  invite: "Invitation code",
  deriving: "Deriving your key. This takes a few seconds…",
  opening_vault: "Opening your settings…",
  signed_in_as: "Signed in as {0}",
  password_note:
    "Your password never leaves this page. It derives the login proof and the key that encrypts your settings; the server sees neither.",

  settings: "Settings",
  back: "Back",
  talk: "Talk",
  hang_up: "Hang up",
  phase_idle: "Ready",
  phase_connecting: "Connecting",
  phase_listening: "Listening",
  phase_speaking: "Speaking",
  phase_working: "Working",
  phase_confirm: "Confirm the action on the screen",
  phase_running: "Running the action",
  transcript: "Transcript",
  transcript_empty: "Press Talk and speak. Say “Jarvis, end the conversation” or press Hang up to finish.",
  you: "You",
  jarvis: "Jarvis",
  not_transcribed: "(not transcribed)",
  ended_idle: "The conversation ended after a minute of silence.",
  ended: "Conversation ended.",

  confirm_action: "Confirm action",
  confirm_explain: "Jarvis wants to run this. Nothing happens until you press Run.",
  run_action: "Run",
  cancel: "Cancel",
  action_canceled: "Action canceled",
  action_timeout: "The action got no confirmation in time, so nothing was changed.",
  action_ran: "Action confirmed and run.",

  openai_key_required: "Add an OpenAI key in Settings.",
  microphone_denied: "Allow microphone access to talk.",
  microphone_open_failed: "Could not open the microphone.",
  webrtc_unsupported: "This browser cannot make voice calls (WebRTC is unavailable).",

  openai_section: "OpenAI",
  openai_key: "OpenAI API key",
  openai_key_saved: "Key saved",
  openai_key_note:
    "Stored encrypted in your Jarvis account. This page uses it to start voice sessions with OpenAI, and sends it to Jarvis Cloud only for tool searches.",
  realtime_model: "Realtime model",
  save: "Save",
  saving: "Saving…",
  openai_settings_saved: "OpenAI settings saved.",
  openai_remove_key: "Remove key",
  openai_key_removed: "OpenAI key removed.",

  t3_machines: "T3 Code machines",
  t3_read_send: "Read and send",
  t3_read_only: "Read only",
  t3_needs_reconnect: "Reconnect to use tools",
  settings_none_configured: "Nothing connected",
  t3_connect_machine: "Connect a machine",
  t3_machine_name: "Machine name",
  t3_connection_line: "Connection line from the machine",
  t3_line_hint: "On the machine, run the Jarvis connection command from the server guide and paste the line it prints.",
  connect: "Connect",
  connecting: "Connecting…",
  t3_enter_machine_name: "Enter the machine name.",
  t3_machine_name_long: "Use a name of at most 40 characters.",
  t3_duplicate_machine_name: "This name is already in use.",
  t3_connection_failed: "Could not connect to T3 through Jarvis Cloud.",
  t3_machine_tools: "T3 machine connected: {0} tools.",
  remove: "Remove",
  delete_named: "Remove “{0}”?",
  machine_removed: "Machine removed.",
  kept_entries: "{0} other saved item(s), such as plugins from the Android app, are kept unchanged.",

  // Errors, as the Android app words them.
  https_invalid: "Enter a valid HTTPS address.",
  cloud_origin_required: "Enter the server HTTPS address without a path.",
  cloud_wrong_server: "This address did not respond as a Jarvis Cloud server.",
  cloud_connect_failed: "Could not connect. Check the server address and your internet connection.",
  cloud_invalid_session: "The server returned an invalid session.",
  cloud_vault_too_large: "Cloud settings exceed 256 KB.",
  cloud_invalid_revision: "The server returned an invalid settings revision.",
  cloud_response_too_large: "The server response is too large.",
  cloud_account_exists: "This account already exists.",
  cloud_check_invite: "Check the invitation code.",
  cloud_registration_closed: "Registration is disabled on the server.",
  cloud_check_email: "Check the email address.",
  cloud_check_credentials: "Check your password or sign in again.",
  cloud_rate_limited: "Too many requests. Try again shortly.",
  cloud_session_expired: "Your session expired. Sign in again.",
  cloud_enter_email: "Enter your email address.",
  cloud_password_length: "Use a password between 12 and 256 characters.",
  cloud_revision_unconfirmed: "Could not confirm the settings revision.",
  cloud_sync_conflict: "Settings changed on another device. Try again.",
  cloud_vault_open_failed: "Could not open cloud settings. Check your password.",
  cloud_vault_read_failed: "Could not read cloud settings.",
  cloud_http_error: "Jarvis Cloud returned HTTP {0}.",
  t3_origin_fixed: "This address is set in the server configuration.",
  t3_origin_denied: "This T3 address is not allowed by Jarvis Cloud.",
  t3_check_request: "Check the T3 address and request parameters.",
  t3_access_denied: "T3 denied access. Check the session and connection permissions.",
  t3_request_rejected: "T3 rejected the request. Check the pairing code and permissions.",
  t3_check_endpoint: "Check the T3 Code address and version.",
  t3_thread_missing: "T3 could not find this thread.",
  t3_unreachable: "Jarvis Cloud cannot connect to T3. Check the NetBird network.",
  t3_dispatch_rejected: "T3 rejected the message. Check the permissions and thread status.",
  t3_dispatch_unconfirmed: "T3 did not confirm delivery. Check the thread before trying again.",
  t3_address_required: "Enter the T3 HTTP or HTTPS address.",
  t3_line_invalid: "Paste the whole line the command printed. It starts with jarvis-t3.",
  tools_outcome_uncertain: "The action may have run, but its result did not arrive. Check before trying again.",
  tools_check_request: "Check the machine and plugin settings.",
  tools_openai_key_rejected: "OpenAI rejected the API key.",
  tools_search_unavailable: "Tool search is unavailable right now. Try again.",
  plugin_tool_missing: "The tool is not connected.",
  plugin_request_large: "The plugin request is too long.",
  http_denied: "Access denied (HTTP {0}).",
  http_error: "The server returned HTTP {0}.",
  action_failed: "Could not complete the action. Check your settings and connection.",
  openai_connect_timeout: "OpenAI did not confirm the connection.",
  openai_check_connection: "Check the OpenAI connection.",
  openai_http_error: "OpenAI rejected the connection (HTTP {0}).",
  openai_error: "OpenAI voice session error{0}.",
  openai_reply_failed: "OpenAI could not generate a reply.",
  openai_connection_lost: "The OpenAI connection was interrupted.",
  openai_response_read_failed: "Could not read the OpenAI response.",
  voice_session_config_failed: "Could not configure the voice session.",
  voice_session_closed: "Voice session ended.",
  voice_session_open_failed: "Could not start the voice session.",
};

export type MessageKey = keyof typeof en;
export type Language = "en" | "uk";

const uk: Record<MessageKey, string> = {
  app_tagline: "Голосовий асистент для Jarvis Cloud",
  language_switch: "English",
  language_label: "Мова / Language",
  source_code: "Вихідний код",

  server_address: "Адреса сервера Jarvis",
  server_checking: "Перевіряю сервер…",
  server_change: "Змінити",
  registration_open: "На цьому сервері будь-хто може створити акаунт.",
  registration_invite: "Цей сервер приймає нових користувачів за запрошенням.",
  registration_closed: "Реєстрацію на цьому сервері вимкнено. Увійди в наявний акаунт.",
  registration_unknown: "Сервер не повідомив, чи приймає він нові акаунти.",
  signin: "Увійти",
  signin_title: "Вхід у Jarvis",
  register_title: "Новий акаунт Jarvis",
  create_account: "Створити акаунт",
  have_account: "У мене вже є акаунт",
  signout: "Вийти",
  email: "Електронна пошта",
  password: "Пароль (від 12 символів)",
  show_password: "Показати пароль",
  invite: "Код запрошення",
  deriving: "Обчислюю ключ. Це триває кілька секунд…",
  opening_vault: "Відкриваю налаштування…",
  signed_in_as: "Ви увійшли як {0}",
  password_note:
    "Пароль не залишає цю сторінку. З нього обчислюються доказ для входу й ключ, яким зашифровано налаштування; сервер не бачить ні того, ні іншого.",

  settings: "Налаштування",
  back: "Назад",
  talk: "Говорити",
  hang_up: "Завершити",
  phase_idle: "Готово",
  phase_connecting: "Підключення",
  phase_listening: "Слухаю",
  phase_speaking: "Говорю",
  phase_working: "Працюю",
  phase_confirm: "Підтвердь дію на екрані",
  phase_running: "Виконую дію",
  transcript: "Розмова",
  transcript_empty: "Натисни «Говорити» і говори. Щоб закінчити, скажи «Джарвіс, заверши розмову» або натисни «Завершити».",
  you: "Ви",
  jarvis: "Jarvis",
  not_transcribed: "(не розпізнано)",
  ended_idle: "Розмову завершено після хвилини тиші.",
  ended: "Розмову завершено.",

  confirm_action: "Підтвердження дії",
  confirm_explain: "Jarvis хоче виконати цю дію. Нічого не станеться, доки ти не натиснеш «Виконати».",
  run_action: "Виконати",
  cancel: "Скасувати",
  action_canceled: "Дію скасовано",
  action_timeout: "Дію не підтверджено вчасно, тож нічого не змінено.",
  action_ran: "Дію підтверджено й виконано.",

  openai_key_required: "Додай ключ OpenAI в налаштуваннях.",
  microphone_denied: "Дозволь доступ до мікрофона, щоб говорити.",
  microphone_open_failed: "Не вдалося відкрити мікрофон.",
  webrtc_unsupported: "Цей браузер не підтримує голосові дзвінки (WebRTC недоступний).",

  openai_section: "OpenAI",
  openai_key: "API-ключ OpenAI",
  openai_key_saved: "Ключ збережено",
  openai_key_note:
    "Зберігається зашифрованим у твоєму акаунті Jarvis. Сторінка використовує його, щоб почати голосову сесію з OpenAI, а до Jarvis Cloud надсилає лише для пошуку інструментів.",
  realtime_model: "Модель Realtime",
  save: "Зберегти",
  saving: "Зберігаю…",
  openai_settings_saved: "Налаштування OpenAI збережено.",
  openai_remove_key: "Видалити ключ",
  openai_key_removed: "Ключ OpenAI видалено.",

  t3_machines: "Машини T3 Code",
  t3_read_send: "Читання й надсилання",
  t3_read_only: "Лише читання",
  t3_needs_reconnect: "Підключіть заново, щоб користуватися інструментами",
  settings_none_configured: "Нічого не підключено",
  t3_connect_machine: "Підключити машину",
  t3_machine_name: "Назва машини",
  t3_connection_line: "Рядок підключення з машини",
  t3_line_hint: "На машині запустіть команду підключення Jarvis з інструкції до сервера і вставте рядок, який вона надрукує.",
  connect: "Підключити",
  connecting: "Підключаю…",
  t3_enter_machine_name: "Введи назву машини.",
  t3_machine_name_long: "Назва має містити не більше 40 символів.",
  t3_duplicate_machine_name: "Ця назва вже використовується.",
  t3_connection_failed: "Не вдалося підключитися до T3 через Jarvis Cloud.",
  t3_machine_tools: "Машину T3 підключено: інструментів — {0}.",
  remove: "Видалити",
  delete_named: "Видалити «{0}»?",
  machine_removed: "Машину видалено.",
  kept_entries: "Інші збережені записи ({0}), як-от плагіни з застосунку Android, залишаються без змін.",

  https_invalid: "Введи дійсну HTTPS-адресу.",
  cloud_origin_required: "Введи HTTPS-адресу сервера без шляху.",
  cloud_wrong_server: "За цією адресою не вдалося підтвердити сервер Jarvis Cloud.",
  cloud_connect_failed: "Не вдалося підключитися. Перевір адресу сервера й інтернет.",
  cloud_invalid_session: "Сервер повернув недійсну сесію.",
  cloud_vault_too_large: "Розмір хмарних налаштувань перевищує 256 КБ.",
  cloud_invalid_revision: "Сервер повернув недійсну версію налаштувань.",
  cloud_response_too_large: "Відповідь сервера надто велика.",
  cloud_account_exists: "Цей акаунт уже існує.",
  cloud_check_invite: "Перевір код запрошення.",
  cloud_registration_closed: "Реєстрацію на сервері вимкнено.",
  cloud_check_email: "Перевір адресу електронної пошти.",
  cloud_check_credentials: "Перевір пароль або увійди знову.",
  cloud_rate_limited: "Забагато запитів. Спробуй трохи пізніше.",
  cloud_session_expired: "Термін дії сесії минув. Увійди знову.",
  cloud_enter_email: "Введи адресу електронної пошти.",
  cloud_password_length: "Пароль має містити від 12 до 256 символів.",
  cloud_revision_unconfirmed: "Не вдалося підтвердити версію налаштувань.",
  cloud_sync_conflict: "Налаштування змінилися на іншому пристрої. Спробуй ще раз.",
  cloud_vault_open_failed: "Не вдалося відкрити хмарні налаштування. Перевір пароль.",
  cloud_vault_read_failed: "Не вдалося прочитати хмарні налаштування.",
  cloud_http_error: "Сервер Jarvis Cloud повернув HTTP {0}.",
  t3_origin_fixed: "Цю адресу задано в конфігурації сервера.",
  t3_origin_denied: "Цю адресу T3 не дозволено на сервері Jarvis.",
  t3_check_request: "Перевір адресу T3 і параметри запиту.",
  t3_access_denied: "T3 відхилив доступ. Перевір термін дії сесії й дозволи.",
  t3_request_rejected: "T3 відхилив запит. Перевір код сполучення й дозволи.",
  t3_check_endpoint: "Перевір адресу й версію T3 Code.",
  t3_thread_missing: "T3 не знайшов цю гілку.",
  t3_unreachable: "Сервер Jarvis не може підключитися до T3. Перевір мережу NetBird.",
  t3_dispatch_rejected: "T3 відхилив повідомлення. Перевір дозволи й стан гілки.",
  t3_dispatch_unconfirmed: "T3 не підтвердив надсилання. Перевір гілку перед повторною спробою.",
  t3_address_required: "Введи HTTP- або HTTPS-адресу T3.",
  t3_line_invalid: "Вставте весь рядок, який надрукувала команда. Він починається з jarvis-t3.",
  tools_outcome_uncertain: "Дію, можливо, виконано, але результат не надійшов. Перевірте, перш ніж повторювати.",
  tools_check_request: "Перевірте налаштування машин і плагінів.",
  tools_openai_key_rejected: "OpenAI відхилив ключ API.",
  tools_search_unavailable: "Пошук інструментів зараз недоступний. Спробуйте ще раз.",
  plugin_tool_missing: "Інструмент не підключено.",
  plugin_request_large: "Запит до плагіна надто довгий.",
  http_denied: "Доступ відхилено (HTTP {0}).",
  http_error: "Сервер повернув HTTP {0}.",
  action_failed: "Не вдалося виконати дію. Перевір налаштування й з’єднання.",
  openai_connect_timeout: "OpenAI не підтвердив з’єднання.",
  openai_check_connection: "Перевір з’єднання з OpenAI.",
  openai_http_error: "OpenAI відхилив підключення (HTTP {0}).",
  openai_error: "Помилка голосової сесії OpenAI{0}.",
  openai_reply_failed: "OpenAI не зміг сформувати відповідь.",
  openai_connection_lost: "З’єднання з OpenAI перервалося.",
  openai_response_read_failed: "Не вдалося прочитати відповідь OpenAI.",
  voice_session_config_failed: "Не вдалося налаштувати голосову сесію.",
  voice_session_closed: "Голосову сесію завершено.",
  voice_session_open_failed: "Не вдалося почати голосову сесію.",
};

const catalogs: Record<Language, Record<MessageKey, string>> = { en, uk };
let current: Language = "en";

export function defaultLanguage(languages: readonly string[]): Language {
  return languages[0]?.toLowerCase().startsWith("uk") ? "uk" : "en";
}

export function setLanguage(language: Language): void {
  current = language;
}

export function language(): Language {
  return current;
}

export function t(key: MessageKey, ...params: (string | number)[]): string {
  return catalogs[current][key].replace(/\{(\d+)\}/g, (_, index: string) => String(params[Number(index)] ?? ""));
}

/** The Android app's CloudClient.Failure messages. */
function cloudErrorKey(code: string): MessageKey {
  switch (code) {
    case "account_exists": return "cloud_account_exists";
    case "invalid_invite": return "cloud_check_invite";
    case "registration_closed": return "cloud_registration_closed";
    case "invalid_email": return "cloud_check_email";
    case "unauthorized": return "cloud_check_credentials";
    case "t3_origin_fixed": return "t3_origin_fixed";
    case "t3_origin_denied": return "t3_origin_denied";
    case "t3_invalid_origin":
    case "t3_invalid_args": return "t3_check_request";
    case "tools_invalid_args":
    case "tools_invalid_server": return "tools_check_request";
    case "openai_key_rejected": return "tools_openai_key_rejected";
    case "picker_unavailable": return "tools_search_unavailable";
    case "t3_access_denied": return "t3_access_denied";
    case "t3_request_rejected": return "t3_request_rejected";
    case "t3_endpoint_missing":
    case "t3_bad_response": return "t3_check_endpoint";
    case "t3_thread_missing": return "t3_thread_missing";
    case "t3_unreachable": return "t3_unreachable";
    case "t3_dispatch_rejected": return "t3_dispatch_rejected";
    case "t3_not_confirmed": return "t3_dispatch_unconfirmed";
    case "auth_busy":
    case "try_again_later":
    case "server_busy": return "cloud_rate_limited";
    default: return "cloud_http_error";
  }
}

/** A message for an error the user can act on, or `fallback` for anything else. */
export function describe(error: unknown, fallback: MessageKey): string {
  if (error instanceof UserError) return t(error.key, ...error.params);
  if (error instanceof CloudError) return t(cloudErrorKey(error.code), error.status);
  if (error instanceof HttpFailure) return t(error.status === 401 || error.status === 403 ? "http_denied" : "http_error", error.status);
  return t(fallback);
}
