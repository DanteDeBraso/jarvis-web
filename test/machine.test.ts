import { describe, expect, it } from "vitest";
import { UserError } from "../src/lib/errors.ts";
import { parseMachineLine } from "../src/lib/machine.ts";

const TOOLS = "t".repeat(40);
const SEND = "s".repeat(40);

describe("machine connection line (ToolGatewayTest)", () => {
  it("carries the address and both tokens", () => {
    expect(parseMachineLine(`  jarvis-t3 http://100.90.0.12:3773 ${TOOLS} ${SEND}\n`)).toEqual({
      url: "http://100.90.0.12:3773/",
      toolsToken: TOOLS,
      sendToken: SEND,
    });
  });

  it("is read only without the send token, and keeps only the origin", () => {
    expect(parseMachineLine(`jarvis-t3 https://t3.example.test/some/path?x=1 ${TOOLS}`)).toEqual({
      url: "https://t3.example.test/",
      toolsToken: TOOLS,
      sendToken: "",
    });
  });

  it("normalizes the address like OkHttp", () => {
    expect(parseMachineLine(`jarvis-t3 HTTP://[::1]:80/x ${TOOLS}`).url).toBe("http://[::1]/");
    expect(parseMachineLine(`jarvis-t3\thttps://T3.Example.TEST:443\t${TOOLS}`).url).toBe("https://t3.example.test/");
    expect(parseMachineLine(`jarvis-t3 https://t3.example.test:8443/#f ${TOOLS}`).url).toBe("https://t3.example.test:8443/");
  });

  it("refuses anything else", () => {
    for (const line of [
      "",
      `jarvis-t3 https://t3.example.test`,
      `jarvis https://t3.example.test ${TOOLS}`,
      `jarvis-t3 https://t3.example.test ${TOOLS} ${SEND} extra`,
      `jarvis-t3 https://t3.example.test short`,
      `jarvis-t3 https://t3.example.test ${TOOLS} short`,
      `jarvis-t3 https://t3.example.test ${"t".repeat(19)}`,
      `jarvis-t3 https://t3.example.test ${"т".repeat(30)}`,
    ]) {
      expect(() => parseMachineLine(line), line).toThrow(new UserError("t3_line_invalid"));
    }
    for (const address of ["ftp://t3.example.test", "https://user:pass@t3.example.test", "t3.example.test"]) {
      expect(() => parseMachineLine(`jarvis-t3 ${address} ${TOOLS}`), address).toThrow(new UserError("t3_address_required"));
    }
  });
});
