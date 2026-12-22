import { strict as assert } from "node:assert";
import { afterEach, describe, it } from "node:test";
import { SINGLEGATE_ENVIRONMENT_ENV_VAR } from "../constants/session";
import { CliError, EXIT } from "../errors";
import {
  forgetRunEnvironment,
  runEnvironment,
  runsFromSource,
} from "./runEnvironment";

/** how the CLI was started: by its published entry, or from source (src/index.ts, which calls runsFromSource) */
type Run = "published" | "source";

/** runs runEnvironment in a run started that way, with SINGLEGATE_ENVIRONMENT set to the value, or unset */
function withEnvironment(value: string | undefined, run: Run) {
  forgetRunEnvironment();
  if (run === "source") runsFromSource();
  if (value === undefined) delete process.env[SINGLEGATE_ENVIRONMENT_ENV_VAR];
  else process.env[SINGLEGATE_ENVIRONMENT_ENV_VAR] = value;
  return runEnvironment();
}

afterEach(() => {
  forgetRunEnvironment();
  delete process.env[SINGLEGATE_ENVIRONMENT_ENV_VAR];
});

describe("runEnvironment", () => {
  it("is production when SINGLEGATE_ENVIRONMENT is unset or empty, published or not", () => {
    for (const run of ["published", "source"] as const) {
      assert.equal(withEnvironment(undefined, run), "production");
      assert.equal(withEnvironment("", run), "production");
    }
  });

  it("is the environment SINGLEGATE_ENVIRONMENT names when run from source", () => {
    assert.equal(withEnvironment("staging", "source"), "staging");
  });

  it("keeps its first choice for the rest of the run", () => {
    assert.equal(withEnvironment("staging", "source"), "staging");
    delete process.env[SINGLEGATE_ENVIRONMENT_ENV_VAR];
    assert.equal(runEnvironment(), "staging");
  });

  it("refuses SINGLEGATE_ENVIRONMENT in the published CLI, even naming one of Singlegate's environments", () => {
    assert.throws(
      () => withEnvironment("staging", "published"),
      (error: unknown) =>
        error instanceof CliError &&
        error.exitCode === EXIT.usage &&
        /published Singlegate CLI, which talks to production only/.test(
          error.message,
        ),
    );
  });

  it("is the published CLI unless the run was marked as from source: forgetting a run forgets that too", () => {
    assert.equal(withEnvironment("staging", "source"), "staging");
    forgetRunEnvironment();
    assert.throws(() => runEnvironment(), /published Singlegate CLI/);
  });

  it("refuses a name that is not one of Singlegate's environments", () => {
    assert.throws(
      () => withEnvironment("stagin", "source"),
      /SINGLEGATE_ENVIRONMENT is 'stagin'; it is one of local, staging, production/,
    );
  });
});
