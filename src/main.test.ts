import { strict as assert } from "node:assert";
import { afterEach, beforeEach, describe, it } from "node:test";
import { EXIT } from "./errors";
import { main } from "./main";
import {
  SINGLEGATE_ENVIRONMENT_ENV_VAR,
  TOKEN_ENV_VAR,
} from "./constants/session";
import {
  forgetRunEnvironment,
  runsFromSource,
} from "./environment/runEnvironment";
import { packageVersion } from "./packageVersion";

/** the version `--version` prints */
const version = packageVersion();

/** what the API answers every request with: a refusal whose message the person must see */
const REFUSAL = {
  statusCode: 400,
  message: "The stamp has no workload with this slug",
};

/** what a run of the CLI wrote, and how it exited */
type Run = { stdout: string; stderr: string; exitCode: number | undefined };

/**
 * runs the CLI with the arguments against an API that refuses everything, capturing what it writes. With an
 * `environment`, the run is the CLI from source with SINGLEGATE_ENVIRONMENT set to it; `published` runs the
 * published CLI with it instead
 */
async function runRefused(
  args: string[],
  environment?: string,
  published = false,
): Promise<Run> {
  const written = { stdout: "", stderr: "" };
  const originals = {
    fetch: globalThis.fetch,
    stdout: process.stdout.write.bind(process.stdout),
    stderr: process.stderr.write.bind(process.stderr),
    argv: process.argv,
  };
  globalThis.fetch = (() =>
    Promise.resolve(
      new Response(JSON.stringify(REFUSAL), {
        status: 400,
        headers: { "content-type": "application/json" },
      }),
    )) as typeof fetch;
  process.stdout.write = ((chunk: string | Uint8Array) => {
    written.stdout += String(chunk);
    return true;
  }) as typeof process.stdout.write;
  process.stderr.write = ((chunk: string | Uint8Array) => {
    written.stderr += String(chunk);
    return true;
  }) as typeof process.stderr.write;
  process.argv = ["node", "singlegate", ...args];
  forgetRunEnvironment();
  if (!published) runsFromSource();
  if (environment === undefined)
    delete process.env[SINGLEGATE_ENVIRONMENT_ENV_VAR];
  else process.env[SINGLEGATE_ENVIRONMENT_ENV_VAR] = environment;
  process.exitCode = undefined;
  try {
    await main();
  } finally {
    globalThis.fetch = originals.fetch;
    process.stdout.write = originals.stdout;
    process.stderr.write = originals.stderr;
    process.argv = originals.argv;
    delete process.env[SINGLEGATE_ENVIRONMENT_ENV_VAR];
  }
  const exitCode =
    typeof process.exitCode === "number" ? process.exitCode : undefined;
  process.exitCode = undefined;
  return { ...written, exitCode };
}

/** the project every command below acts on, so none needs a linked directory */
const PROJECT = ["--org", "acme", "--project", "shop"];

/** a stamp of it, for the commands that act on one */
const STAMP = [...PROJECT, "--stamp", "stg01.us-east"];

describe("an API refusal, in every output mode", () => {
  beforeEach(() => {
    process.env[TOKEN_ENV_VAR] = "test-token";
  });
  afterEach(() => {
    delete process.env[TOKEN_ENV_VAR];
  });

  for (const command of [
    ["workloads", "deployments", "--workload", "web", ...STAMP],
    ["workloads", "info", "web", ...STAMP],
    ["workloads", ...STAMP],
    ["workloads", "builds", "--workload", "web", ...STAMP],
    ["environments", "--org", "acme"],
    ["regions", "--org", "acme"],
    ["stamps", "--org", "acme"],
    ["stamps", "available", ...PROJECT],
    ["env", "--workload", "web", ...STAMP],
    ["workloads", "deploy", "web", ...STAMP],
  ]) {
    for (const json of [["--json"], []]) {
      for (const jsonAt of ["before", "after"] as const) {
        if (json.length === 0 && jsonAt === "after") continue;
        const args =
          jsonAt === "before" ? [...json, ...command] : [...command, ...json];
        it(`reaches stderr with a failing exit, stdout empty: singlegate ${args.join(" ")}`, async () => {
          const run = await runRefused(args);
          assert.match(
            run.stderr,
            /Error: The platform API refused the request: The stamp has no workload with this slug/,
          );
          assert.equal(run.stdout, "");
          assert.equal(run.exitCode, EXIT.failure);
        });
      }
    }
  }
});

describe("the environment a run talks to", () => {
  it("is production with no SINGLEGATE_ENVIRONMENT, named by --version", async () => {
    const run = await runRefused(["--version"]);
    assert.equal(run.stdout, `${version} (production)\n`);
    assert.equal(run.stderr, "");
  });

  it("has no flag that selects another platform: --staging is an unknown option", async () => {
    const run = await runRefused(["--staging", "auth", "whoami"]);
    assert.match(run.stderr, /unknown option '--staging'/);
    assert.equal(run.exitCode, EXIT.usage);
  });

  it("is production with an empty SINGLEGATE_ENVIRONMENT, and this machine's API with local", async () => {
    assert.equal(
      (await runRefused(["--version"], "")).stdout,
      `${version} (production)\n`,
    );
    assert.equal(
      (await runRefused(["--version"], "local")).stdout,
      `${version} (local)\n`,
    );
  });

  it("refuses a SINGLEGATE_ENVIRONMENT that is not one of Singlegate's environments", async () => {
    const run = await runRefused(["auth", "whoami"], "stagin");
    assert.match(
      run.stderr,
      /SINGLEGATE_ENVIRONMENT is 'stagin'; it is one of/,
    );
    assert.equal(run.exitCode, EXIT.usage);
  });

  it("is refused by the published CLI, which names no other environment", async () => {
    const run = await runRefused(["--version"], "staging", true);
    assert.match(run.stderr, /published Singlegate CLI/);
    assert.equal(run.stdout, "");
    assert.equal(run.exitCode, EXIT.usage);
  });

  it("is the environment SINGLEGATE_ENVIRONMENT names, with its API on stderr", async () => {
    const staging = await runRefused(["--version"], "staging");
    assert.equal(staging.stdout, `${version} (staging)\n`);
    assert.match(
      staging.stderr,
      /Using Singlegate's staging API \(https:\/\/api\.singlegate-stg\.com\), not production\./,
    );
  });
});
