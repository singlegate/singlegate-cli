import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { browserCommand } from "./browserCommand";

const LINK = new URL(
  "https://console.singlegate.com/device?user_code=ABCD-EFGH",
);

describe("browserCommand", () => {
  it("opens the parsed href with open on macOS and xdg-open on Linux", () => {
    assert.deepEqual(browserCommand("darwin", LINK), {
      command: "open",
      args: [LINK.href],
    });
    assert.deepEqual(browserCommand("linux", LINK), {
      command: "xdg-open",
      args: [LINK.href],
    });
  });

  it("never goes through cmd on Windows", () => {
    const { command, args } = browserCommand("win32", LINK);
    assert.equal(command, "rundll32");
    assert.deepEqual(args, ["url.dll,FileProtocolHandler", LINK.href]);
  });

  it("passes the href as one argument that cannot start with -", () => {
    const { args } = browserCommand(
      "linux",
      new URL("https://console.singlegate.com/-a"),
    );
    assert.equal(args.length, 1);
    assert.ok(!args[0].startsWith("-"));
  });
});
