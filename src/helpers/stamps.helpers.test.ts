import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { CliError } from "../errors";
import { copyBranches } from "./stamps.helpers";

describe("copyBranches", () => {
  it("gives every workload the target's suggested branch", () => {
    assert.deepEqual(copyBranches(["api", "web"], "main", []), {
      api: { branch: "main" },
      web: { branch: "main" },
    });
  });

  it("lets --branch override one workload's", () => {
    assert.deepEqual(copyBranches(["api", "web"], "main", ["web=release/eu"]), {
      api: { branch: "main" },
      web: { branch: "release/eu" },
    });
  });

  it("needs a --branch for each workload when the target suggests none", () => {
    assert.throws(
      () => copyBranches(["api", "web"], null, ["api=main"]),
      (error: unknown) =>
        error instanceof CliError && /for web:/.test(error.message),
    );
    assert.deepEqual(copyBranches(["api"], null, ["api=main"]), {
      api: { branch: "main" },
    });
  });

  it("refuses a --branch for a workload the source lacks", () => {
    assert.throws(
      () => copyBranches(["api"], "main", ["worker=main"]),
      (error: unknown) =>
        error instanceof CliError && /names worker/.test(error.message),
    );
  });

  it("refuses a --branch without both a workload and a branch", () => {
    for (const pair of ["api", "api=", "=main"]) {
      assert.throws(() => copyBranches(["api"], "main", [pair]), CliError);
    }
  });

  it("sends nothing for a source with no workloads", () => {
    assert.deepEqual(copyBranches([], null, []), {});
  });
});
