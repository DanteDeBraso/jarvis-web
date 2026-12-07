// T3 Code machine addresses and the connection line a machine prints (ToolGateway.parse, T3Client).

import { UserError } from "./errors.ts";

export interface MachineLine {
  /** The machine's origin, such as `http://100.90.0.12:3773/`. */
  url: string;
  /** The session token for tools over MCP. */
  toolsToken: string;
  /** The session token for sending messages to threads; empty for a read-only machine. */
  sendToken: string;
}

export const LINE_PREFIX = "jarvis-t3";
// Java's \s: space, tab, line feed, vertical tab, form feed and carriage return.
const JAVA_SPACE = /[ \t\n\x0B\f\r]+/;
const JAVA_TRIM = /^[\x00-\x20]+|[\x00-\x20]+$/g;
const TOKEN = /^[\x21-\x7e]{20,8192}$/;

/** Parses an HTTP or HTTPS address without credentials, like OkHttp's HttpUrl.parse. */
export function t3Address(input: string): URL {
  let url: URL;
  try {
    url = new URL(input.replace(JAVA_TRIM, ""));
  } catch {
    throw new UserError("t3_address_required");
  }
  if ((url.protocol !== "http:" && url.protocol !== "https:") || !url.hostname || url.username || url.password) {
    throw new UserError("t3_address_required");
  }
  return url;
}

/** The address with its path, query and fragment removed: `scheme://host[:port]/`. */
export function t3Origin(url: URL): string {
  return `${url.protocol}//${url.host}/`;
}

/** Parses `jarvis-t3 <address> <tools token> [<send token>]`. */
export function parseMachineLine(line: string): MachineLine {
  const parts = line.replace(JAVA_TRIM, "").split(JAVA_SPACE);
  if (parts.length < 3 || parts.length > 4 || parts[0] !== LINE_PREFIX) throw new UserError("t3_line_invalid");
  const toolsToken = parts[2]!;
  const sendToken = parts.length === 4 ? parts[3]! : "";
  if (!TOKEN.test(toolsToken) || (sendToken !== "" && !TOKEN.test(sendToken))) throw new UserError("t3_line_invalid");
  return { url: t3Origin(t3Address(parts[1]!)), toolsToken, sendToken };
}
