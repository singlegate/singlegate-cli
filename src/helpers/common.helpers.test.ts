import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expectStatus } from "../api/client";
import { apiResult } from "../testing/apiResult";
import { CliError, EXIT } from "../errors";
import { databaseUrlVariable } from "../output/connectionVariables";
import {
  withIdempotencyKey,
  readJsonBody,
  mergeBody,
  collect,
  identityUpdateBody,
  connectionVariablesErrorRows,
  variableConsumersText,
  sessionReason,
} from "./common.helpers";
import { scriptedInputs, scriptedPrompter } from "../inputs/scriptedInputs";
import {
  forgetRunEnvironment,
  runsFromSource,
} from "../environment/runEnvironment";
import { SINGLEGATE_ENVIRONMENT_ENV_VAR } from "../constants/session";

const KEY = "0b7c6a52-6f0e-4f1b-9a51-1f1e2d3c4b5a";
const HINT = `rerun with --idempotency-key ${KEY}`;

/** an API answer, as the client returns it */
const answer = (status: number, headers: Record<string, string> = {}) =>
  apiResult(status, { message: `answered ${status}` }, headers);

/** what withIdempotencyKey throws when the write fails as `write` does */
async function failureOf(write: () => unknown): Promise<Error> {
  try {
    await withIdempotencyKey({ idempotencyKey: KEY }, async () => {
      write();
    });
  } catch (thrown) {
    assert.ok(thrown instanceof Error);
    return thrown;
  }
  assert.fail("the write should have failed");
}

describe("withIdempotencyKey's retry hint", () => {
  for (const [label, status] of [
    ["a 409 refusal, such as a protected environment's", 409],
    ["a validation 400", 400],
    ["a 404", 404],
    ["a 403", 403],
  ] as const) {
    it(`is not shown for ${label}: rerunning is refused again`, async () => {
      const failure = await failureOf(() => expectStatus(answer(status), 201));
      assert.ok(failure instanceof CliError);
      assert.doesNotMatch(failure.message, /idempotency-key/);
      assert.match(failure.message, new RegExp(`answered ${status}`));
    });
  }

  it("keeps a refusal's exit code", async () => {
    const failure = await failureOf(() => expectStatus(answer(404), 201));
    assert.ok(failure instanceof CliError);
    assert.equal(failure.exitCode, EXIT.notFound);
  });

  it("is not shown for a local error, before anything was sent", async () => {
    const failure = await failureOf(() => {
      throw new CliError("--from is required", EXIT.usage);
    });
    assert.doesNotMatch(failure.message, /idempotency-key/);
  });

  for (const [label, response] of [
    ["a server error", answer(503)],
    [
      "a 409 while the key's first request is still running",
      answer(409, { "retry-after": "2" }),
    ],
  ] as const) {
    it(`is shown for ${label}`, async () => {
      const failure = await failureOf(() => expectStatus(response, 201));
      assert.match(failure.message, new RegExp(HINT));
    });
  }

  it("is shown for a broken connection", async () => {
    const failure = await failureOf(() => {
      throw new TypeError("fetch failed", { cause: { code: "ECONNRESET" } });
    });
    assert.match(failure.message, new RegExp(HINT));
  });

  it("is shown for a timeout", async () => {
    const failure = await failureOf(() => {
      throw new DOMException("The operation timed out", "TimeoutError");
    });
    assert.match(failure.message, new RegExp(HINT));
  });
});

/** a directory for the files the tests of readJsonBody and mergeBody read */
const dir = mkdtempSync(join(tmpdir(), "cli-common-helpers-"));
/** writes a file there, and returns its path */
const file = (name: string, content: string) => {
  const path = join(dir, name);
  writeFileSync(path, content);
  return path;
};

describe("readJsonBody", () => {
  it("reads a JSON object", () => {
    assert.deepEqual(readJsonBody(file("ok.json", '{"a":1}')), { a: 1 });
  });

  it("refuses a file that is missing, not JSON, or not an object", () => {
    assert.throws(
      () => readJsonBody(join(dir, "missing.json")),
      /Could not read/,
    );
    assert.throws(() => readJsonBody(file("bad.json", "{nope")), /is not JSON/);
    assert.throws(
      () => readJsonBody(file("list.json", "[1]")),
      /must hold a JSON object/,
    );
  });
});

describe("mergeBody", () => {
  it("reads an object, and lays the flags that were set over it", () => {
    const path = file("body.json", '{"name":"old","sizeGiB":10}');
    assert.deepEqual(mergeBody(path, { name: "new", type: undefined }), {
      name: "new",
      sizeGiB: 10,
    });
    assert.deepEqual(mergeBody(undefined, { name: "only" }), { name: "only" });
  });
});

describe("collect", () => {
  it("starts a list for an option with no default, and adds to it", () => {
    assert.deepEqual(collect("push", undefined), ["push"]);
    assert.deepEqual(collect("tag:v*", ["push"]), ["push", "tag:v*"]);
  });

  it("starts over after a --no- form left false", () => {
    assert.deepEqual(collect("push", false), ["push"]);
  });
});

describe("identityUpdateBody", () => {
  const base = {
    kind: "database" as const,
    current: { name: "orders", envPrefix: "ORDERS" },
    urlVariable: databaseUrlVariable,
    consumers: [{ name: "api" }, { name: "jobs" }],
  };

  it("sends only the fields given, and a rename needs no confirmation", () => {
    assert.deepEqual(
      identityUpdateBody({ ...base, flags: { name: "Orders (EU)" } }),
      { name: "Orders (EU)" },
    );
  });

  it("refuses a new prefix without --yes, naming the old and new variables and who restarts", () => {
    assert.throws(
      () => identityUpdateBody({ ...base, flags: { envPrefix: "SALES" } }),
      (error: unknown) =>
        error instanceof CliError &&
        error.exitCode === EXIT.usage &&
        error.message.includes(
          "SALES_DATABASE_URL instead of ORDERS_DATABASE_URL",
        ) &&
        error.message.includes("2 workload(s) are restarted: api, jobs."),
    );
    assert.deepEqual(
      identityUpdateBody({ ...base, flags: { envPrefix: "SALES", yes: true } }),
      { envPrefix: "SALES" },
    );
  });

  it("names the bare variables when the prefix is taken away", () => {
    assert.throws(
      () => identityUpdateBody({ ...base, flags: { envPrefix: "" } }),
      (error: unknown) =>
        error instanceof CliError &&
        error.message.includes("DATABASE_URL instead of ORDERS_DATABASE_URL"),
    );
    assert.deepEqual(
      identityUpdateBody({ ...base, flags: { envPrefix: "", yes: true } }),
      { envPrefix: "" },
    );
  });

  it("refuses an update that changes nothing", () => {
    assert.throws(
      () => identityUpdateBody({ ...base, flags: { envPrefix: "ORDERS" } }),
      /Nothing to change/,
    );
  });
});

describe("connectionVariablesErrorRows", () => {
  it("adds no row while the variables could be given", () => {
    assert.deepEqual(
      connectionVariablesErrorRows({ connectionVariablesError: null }),
      [],
    );
  });

  it("says why they could not, and what it stops", () => {
    assert.deepEqual(
      connectionVariablesErrorRows({
        connectionVariablesError: "the key service refused the decrypt",
      }),
      [
        [
          "Variables",
          "not given, so the stamp's workloads that receive them fail to start: the key service refused the decrypt",
        ],
      ],
    );
  });
});

describe("variableConsumersText", () => {
  it("names the stamp's workloads that receive the variables", () => {
    assert.equal(
      variableConsumersText([{ name: "web" }, { name: "jobs" }]),
      "web, jobs",
    );
  });

  it("says when none does", () => {
    assert.equal(variableConsumersText([]), "none in this stamp");
  });
});

describe("sessionReason", () => {
  /** runs the CLI against this environment, as from source, for one test */
  const against = (environment: "production" | "staging") => {
    forgetRunEnvironment();
    runsFromSource();
    if (environment === "production") {
      delete process.env[SINGLEGATE_ENVIRONMENT_ENV_VAR];
    } else {
      process.env[SINGLEGATE_ENVIRONMENT_ENV_VAR] = environment;
    }
  };
  const restore = () => {
    delete process.env[SINGLEGATE_ENVIRONMENT_ENV_VAR];
    forgetRunEnvironment();
  };

  it("on production, takes --reason without asking", async () => {
    against("production");
    try {
      const inputs = scriptedInputs({ opts: { reason: "check orders" } });
      assert.equal(await sessionReason(inputs, "check orders"), "check orders");
    } finally {
      restore();
    }
  });

  it("on production, asks for the reason when --reason is missing", async () => {
    against("production");
    try {
      const { prompter, asked } = scriptedPrompter(["check orders"]);
      const inputs = scriptedInputs({ interactive: true, prompter });
      assert.equal(await sessionReason(inputs, undefined), "check orders");
      assert.equal(asked.length, 1);
    } finally {
      restore();
    }
  });

  it("on production, refuses to go on without --reason when nobody can be asked", async () => {
    against("production");
    try {
      await assert.rejects(
        sessionReason(scriptedInputs(), undefined),
        (error: unknown) =>
          error instanceof CliError &&
          error.exitCode === EXIT.usage &&
          error.message.includes("--reason"),
      );
    } finally {
      restore();
    }
  });

  it("elsewhere, never asks: --reason when given, otherwise none", async () => {
    against("staging");
    try {
      const { prompter, asked } = scriptedPrompter();
      const inputs = scriptedInputs({ interactive: true, prompter });
      assert.equal(await sessionReason(inputs, undefined), undefined);
      assert.equal(await sessionReason(inputs, "a look"), "a look");
      assert.equal(asked.length, 0);
    } finally {
      restore();
    }
  });
});
