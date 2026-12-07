// Errors that carry a message for the user, as message keys the UI translates.

import type { MessageKey } from "../i18n.ts";

/** A failure the user can act on, such as an invalid address. Its message is translated when shown. */
export class UserError extends Error {
  readonly key: MessageKey;
  readonly params: readonly (string | number)[];

  constructor(key: MessageKey, ...params: (string | number)[]) {
    super(key);
    this.key = key;
    this.params = params;
  }
}

/** Jarvis Cloud answered with an HTTP error, usually with a code such as `account_exists`. */
export class CloudError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(`Jarvis Cloud HTTP ${status}${code ? ` (${code})` : ""}`);
    this.status = status;
    this.code = code;
  }
}

/** A plugin webhook answered with an HTTP error. */
export class HttpFailure extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}
