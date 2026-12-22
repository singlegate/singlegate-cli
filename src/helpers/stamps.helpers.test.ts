import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { CliError } from "../errors";
import { copyBranches } from "./stamps.helpers";

/** the source stamp's workloads, whose slugs are random */
const API = { slug: "a1b2c3d", name: "api" };
const WEB = { slug: "w9x8y7z", name: "Web" };

describe("copyBranches", () => {
  it("gives every workload the target's suggested branch", () => {
    assert.deepEqual(copyBranches([API, WEB], "main", []), {
      [API.slug]: { branch: "main" },
      [WEB.slug]: { branch: "main" },
    });
  });

  it("lets --branch override one workload's", () => {
    assert.deepEqual(copyBranches([API, WEB], "main", ["web=release/eu"]), {
      [API.slug]: { branch: "main" },
      [WEB.slug]: { branch: "release/eu" },
    });
  });

  it("needs a --branch for each workload when the target suggests none", () => {
    assert.throws(
      () => copyBranches([API, WEB], null, ["api=main"]),
      (error: unknown) =>
        error instanceof CliError && /for Web:/.test(error.message),
    );
    assert.deepEqual(copyBranches([API], null, ["api=main"]), {
      [API.slug]: { branch: "main" },
    });
  });

  it("takes the workload by its name in any case, and never by its slug", () => {
    assert.deepEqual(copyBranches([WEB], null, ["WEB=main"]), {
      [WEB.slug]: { branch: "main" },
    });
    assert.throws(
      () => copyBranches([WEB], "main", [`${WEB.slug}=main`]),
      (error: unknown) =>
        error instanceof CliError && /by name: Web/.test(error.message),
    );
  });

  it("refuses a --branch for a workload the source lacks", () => {
    assert.throws(
      () => copyBranches([API], "main", ["worker=main"]),
      (error: unknown) =>
        error instanceof CliError && /names worker/.test(error.message),
    );
  });

  it("refuses a --branch without both a workload and a branch", () => {
    for (const pair of ["api", "api=", "=main"]) {
      assert.throws(() => copyBranches([API], "main", [pair]), CliError);
    }
  });

  it("sends nothing for a source with no workloads", () => {
    assert.deepEqual(copyBranches([], null, []), {});
  });
});
