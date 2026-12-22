import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { CliError } from "../errors";
import { findApiToken } from "./findApiToken";

const tokens = [
  { id: "t1", name: "deploy bot", displayPrefix: "cpt_aaaa1111" },
  { id: "t2", name: "ci", displayPrefix: "cpt_bbbb2222" },
  { id: "t3", name: "ci", displayPrefix: "cpt_cccc3333" },
  { id: "t4", name: "cpt_aaaa1111", displayPrefix: "cpt_dddd4444" },
];

const exitCode = (ref: string) => {
  try {
    findApiToken(tokens, ref, "acme");
  } catch (error) {
    assert.ok(error instanceof CliError);
    return { code: error.exitCode, message: error.message };
  }
  assert.fail("expected a refusal");
};

describe("findApiToken", () => {
  it("finds one token by id, name or prefix, with or without the list's ellipsis", () => {
    assert.equal(findApiToken(tokens, "t2", "acme").id, "t2");
    assert.equal(findApiToken(tokens, "deploy bot", "acme").id, "t1");
    assert.equal(findApiToken(tokens, "cpt_bbbb2222…", "acme").id, "t2");
  });

  it("refuses no match as not found", () => {
    assert.equal(exitCode("nothing").code, 5);
  });

  it("refuses several matches, listing their ids", () => {
    assert.match(exitCode("ci").message, /t2, t3/);
    // a prefix and another token's name
    assert.match(exitCode("cpt_aaaa1111").message, /t1, t4/);
  });
});
