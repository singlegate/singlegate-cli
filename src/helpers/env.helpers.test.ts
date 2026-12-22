import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CliError } from "../errors";
import { scriptedInputs } from "../inputs/scriptedInputs";
import {
  keepStoredVariables,
  resolveVariableScope,
  type VariableScopeFlags,
  parseAssignments,
  parseVersionNumber,
  secretAssignments,
  sourceText,
  type SecretValueSource,
} from "./env.helpers";

describe("keepStoredVariables", () => {
  it("keeps masked secrets unchanged and plain values as they are", () => {
    assert.deepEqual(
      keepStoredVariables({
        TOKEN: {
          value: null,
          missing: false,
          isSecret: true,
          availableAtBuild: true,
        },
        REGION: {
          value: "eu-west-1",
          missing: false,
          isSecret: false,
          availableAtBuild: false,
        },
      }),
      {
        TOKEN: {
          unchanged: true,
          isSecret: true,
          availableAtBuild: true,
        },
        REGION: {
          value: "eu-west-1",
          isSecret: false,
          availableAtBuild: false,
        },
      },
    );
  });

  it("keeps a secret with no value unchanged, so it stays missing until set", () => {
    assert.deepEqual(
      keepStoredVariables({
        STRIPE_KEY: {
          value: null,
          missing: true,
          isSecret: true,
          availableAtBuild: false,
        },
      }),
      {
        STRIPE_KEY: {
          unchanged: true,
          isSecret: true,
          availableAtBuild: false,
        },
      },
    );
  });
});

/** resolves the scope of a run with these flags, nobody to ask, and an API the refusals never reach */
const scopeOf = (flags: VariableScopeFlags) =>
  resolveVariableScope(scriptedInputs({ opts: { ...flags } }), flags);

/** whether a rejection is a CliError whose message matches */
const refusedWith = (pattern: RegExp) => (error: unknown) =>
  error instanceof CliError && pattern.test(error.message);

describe("resolveVariableScope", () => {
  it("refuses without --level: no level is assumed", async () => {
    await assert.rejects(
      scopeOf({}),
      refusedWith(
        /Pass --level \(organization, team, project, stamp, workload\)/,
      ),
    );
  });

  it("refuses --workload alone: a workload's variables are one level, named with --level", async () => {
    await assert.rejects(
      scopeOf({ workload: "web7890" }),
      refusedWith(/Pass --level/),
    );
  });

  for (const level of ["organization", "team", "project", "stamp"]) {
    it(`refuses --workload with --level ${level}, whose variables reach every workload under it`, async () => {
      await assert.rejects(
        scopeOf({ level, workload: "web7890" }),
        refusedWith(/takes no --workload/),
      );
    });
  }

  it("refuses a level that is not one of the five, such as the old placement level", async () => {
    for (const level of ["environment", "region", "placement"]) {
      await assert.rejects(
        scopeOf({ level }),
        refusedWith(
          /--level must be one of organization, team, project, stamp, workload/,
        ),
      );
    }
  });
});

describe("parseAssignments", () => {
  it("splits on the first =, keeping = in values", () => {
    assert.deepEqual(
      parseAssignments(["A=1", "URL=postgres://u:p@h/db?x=y", "EMPTY="]),
      {
        A: "1",
        URL: "postgres://u:p@h/db?x=y",
        EMPTY: "",
      },
    );
  });

  it("rejects what is not KEY=value: no equals sign, or no name", () => {
    for (const pair of ["noequals", "=value"]) {
      assert.throws(() => parseAssignments([pair]), CliError);
    }
  });

  it("leaves which names are valid to the API", () => {
    assert.deepEqual(parseAssignments(["BAD-NAME=x"]), { "BAD-NAME": "x" });
  });
});

describe("parseVersionNumber", () => {
  it("reads a number, with or without a v", () => {
    assert.equal(parseVersionNumber("3"), 3);
    assert.equal(parseVersionNumber("v12"), 12);
    assert.equal(parseVersionNumber(" V4 "), 4);
  });

  it("refuses zero, negatives, fractions and words", () => {
    for (const value of ["0", "-1", "1.5", "latest", ""]) {
      assert.throws(() => parseVersionNumber(value), CliError);
    }
  });
});

/** a terminal source whose prompt answers from `answers` and records each name asked */
function terminal(answers: Record<string, string>) {
  const asked: string[] = [];
  const source: SecretValueSource = {
    stdinIsTTY: true,
    readStdin: () => assert.fail("a terminal is never read as a pipe"),
    ask: async (name) => {
      asked.push(name);
      return answers[name];
    },
  };
  return { asked, source };
}

/** a pipe source carrying `content` */
const piped = (content: string): SecretValueSource => ({
  stdinIsTTY: false,
  readStdin: () => content,
  ask: async () => assert.fail("a pipe is never prompted"),
});

describe("secretAssignments", () => {
  it("refuses a value on the command line, naming the variable and the other ways", async () => {
    await assert.rejects(
      secretAssignments(["DATABASE_URL=postgres://x"], piped("")),
      (error) =>
        error instanceof CliError &&
        /never taken on the command line/.test(error.message) &&
        /\(DATABASE_URL\)/.test(error.message) &&
        /--from-file/.test(error.message) &&
        !error.message.includes("postgres://x"),
    );
  });

  it("asks for each name at a terminal, without the value on the command line", async () => {
    const { asked, source } = terminal({ A: "one", B: "two" });
    assert.deepEqual(await secretAssignments(["A", "B"], source), {
      A: "one",
      B: "two",
    });
    assert.deepEqual(asked, ["A", "B"]);
  });

  it("reads one value from a pipe, dropping the final newline", async () => {
    assert.deepEqual(await secretAssignments(["TOKEN"], piped("s3cret\n")), {
      TOKEN: "s3cret",
    });
  });

  it("reads one value from --from-file, even with a terminal", async () => {
    const dir = mkdtempSync(join(tmpdir(), "secret-"));
    const path = join(dir, "key.pem");
    writeFileSync(path, "line one\nline two\n");
    const { source } = terminal({});
    assert.deepEqual(
      await secretAssignments(["KEY"], { ...source, fromFile: path }),
      { KEY: "line one\nline two" },
    );
  });

  it("refuses several names for one file or pipe, an empty value and an empty name", async () => {
    await assert.rejects(
      secretAssignments(["A", "B"], piped("x")),
      /one variable \(got 2\)/,
    );
    await assert.rejects(secretAssignments(["A"], piped("\n")), /is empty/);
    await assert.rejects(secretAssignments([""], piped("x")), /needs a name/);
  });
});

describe("sourceText", () => {
  /** a source of the given level, set by a database or store, or by the level itself */
  const source = (
    level: string,
    resource: { id: string; slug: string; name: string } | null,
  ) => ({ level, resource }) as Parameters<typeof sourceText>[0];

  it("names the database or store a connection variable comes from, never its slug", () => {
    assert.equal(
      sourceText(
        source("database", { id: "d1", slug: "k3x9a2m", name: "orders" }),
      ),
      "database orders",
    );
  });

  it("is the level alone for a variable a level sets", () => {
    assert.equal(sourceText(source("project", null)), "project");
  });
});
