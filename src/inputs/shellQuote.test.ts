import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { shellQuote } from "./shellQuote";

describe("shellQuote", () => {
  it("leaves plain words as they are", () => {
    for (const word of [
      "web",
      "production.us-east",
      "a@b.co",
      "/data",
      "A=1",
    ]) {
      assert.equal(shellQuote(word), word);
    }
  });

  it("quotes spaces, expansions, quotes and the empty word", () => {
    assert.equal(shellQuote("My shop"), "'My shop'");
    assert.equal(shellQuote("$HOME"), "'$HOME'");
    assert.equal(shellQuote("it's"), "'it'\\''s'");
    assert.equal(shellQuote(""), "''");
  });
});
