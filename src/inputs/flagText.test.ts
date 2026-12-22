import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { flagText } from "./flagText";

describe("flagText", () => {
  it("types an option as a kebab-case flag and an argument in angle brackets", () => {
    assert.equal(flagText("gitInstallation", false), "--git-installation");
    assert.equal(flagText("org", false), "--org");
    assert.equal(flagText("workload", true), "<workload>");
  });
});
