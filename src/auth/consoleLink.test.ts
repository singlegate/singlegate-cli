import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { checkConsoleLink } from "./consoleLink";

const PRODUCTION = "https://console.singlegate.com";
const STAGING = "https://console.singlegate-stg.com";

describe("checkConsoleLink", () => {
  it("opens the environment's own console link, as its parsed href", () => {
    const url = checkConsoleLink(
      `${PRODUCTION}/device?user_code=ABCD-EFGH`,
      "production",
    );
    assert.equal(url?.href, `${PRODUCTION}/device?user_code=ABCD-EFGH`);
    assert.equal(
      checkConsoleLink(`${STAGING}/device`, "staging")?.href,
      `${STAGING}/device`,
    );
  });

  it("refuses another environment's console", () => {
    assert.equal(checkConsoleLink(`${STAGING}/device`, "production"), null);
  });

  it("refuses a hostile link: a Windows command line, a file, a bare program, a link that reads as an option", () => {
    for (const link of [
      "https://x/&calc.exe",
      `https://console.singlegate.com.evil.example/device`,
      "file:///etc/passwd",
      "calc.exe",
      "-a Calculator",
      "--help",
      "\\\\attacker\\share\\tool.exe",
      "javascript:alert(1)",
    ]) {
      assert.equal(checkConsoleLink(link, "production"), null, link);
    }
  });

  it("refuses http outside local, another port, and credentials in the link", () => {
    assert.equal(
      checkConsoleLink("http://console.singlegate.com/device", "production"),
      null,
    );
    assert.equal(
      checkConsoleLink(
        "https://console.singlegate.com:8443/device",
        "production",
      ),
      null,
    );
    assert.equal(
      checkConsoleLink(
        "https://user:pass@console.singlegate.com/device",
        "production",
      ),
      null,
    );
  });

  it("allows plain http only for local, on the console's dev server", () => {
    assert.equal(
      checkConsoleLink("http://localhost:3000/device", "local")?.href,
      "http://localhost:3000/device",
    );
    assert.equal(
      checkConsoleLink("https://localhost:3000/device", "local"),
      null,
    );
    assert.equal(
      checkConsoleLink("http://localhost:4000/device", "local"),
      null,
    );
  });

  it("parses away anything that could be read as an option: the href always starts with the scheme", () => {
    const url = checkConsoleLink(`${PRODUCTION}/-a%20Calculator`, "production");
    assert.ok(url?.href.startsWith("https://"));
  });
});
