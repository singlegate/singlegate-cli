import { strict as assert } from "node:assert";
import { afterEach, beforeEach, describe, it } from "node:test";
import { CliError, EXIT } from "../errors";
import { fixedChoices } from "./fixedChoices";
import { defineInput } from "./input";
import { scriptedInputs, scriptedPrompter } from "./scriptedInputs";

/** an input with options, for these tests */
const ENGINE = defineInput({
  name: "engine",
  noun: "engine",
  question: "Which engine?",
  needs: [],
  choices: fixedChoices(["postgres", "mysql"]),
});

/** whether a rejection is a usage error whose message is exactly this */
const usageError = (message: string) => (error: unknown) =>
  error instanceof CliError &&
  error.exitCode === EXIT.usage &&
  error.message === message;

describe("CommandInputs", () => {
  let written: string[];
  let restore: () => void;

  beforeEach(() => {
    written = [];
    const original = process.stderr.write.bind(process.stderr);
    process.stderr.write = ((chunk: string | Uint8Array) => {
      written.push(String(chunk));
      return true;
    }) as typeof process.stderr.write;
    restore = () => {
      process.stderr.write = original;
    };
  });

  afterEach(() => restore());

  it("reaches the API only when something needs it, so a usage error needs no sign-in", async () => {
    const inputs = scriptedInputs();
    await assert.rejects(
      inputs.resolve(ENGINE),
      usageError("Which engine? Pass --engine (postgres, mysql)."),
    );
    assert.throws(() => inputs.api, /The API was reached/);
  });

  it("reads an argument and an option alike, and prints nothing when nothing was asked", async () => {
    const inputs = scriptedInputs({
      opts: { engine: "mysql" },
      interactive: true,
    });
    assert.deepEqual(await inputs.resolve(ENGINE), { engine: "mysql" });
    inputs.printCommand();
    assert.deepEqual(written, []);
  });

  it("prints the command that needs no question once, after a run that asked", async () => {
    const { prompter } = scriptedPrompter(["postgres", true]);
    const inputs = scriptedInputs({
      typed: ["db", "create", "--name", "orders"],
      opts: { name: "orders" },
      interactive: true,
      prompter,
    });
    await inputs.resolve(ENGINE);
    assert.equal(await inputs.confirm("Create it?"), true);
    inputs.printCommand();
    inputs.printCommand();
    assert.equal(written.length, 1);
    assert.match(
      written[0],
      /Without questions: singlegate db create --name orders --engine postgres --yes/,
    );
  });

  it("does not ask for what a --file body provided", async () => {
    const inputs = scriptedInputs();
    inputs.provide(ENGINE, "postgres");
    assert.deepEqual(await inputs.resolve(ENGINE), { engine: "postgres" });
  });

  it("confirms with --yes, by asking, or not at all when nobody can be asked", async () => {
    assert.equal(
      await scriptedInputs({ opts: { yes: true } }).confirm("Delete it?"),
      true,
    );
    await assert.rejects(
      scriptedInputs().confirm("Delete it?"),
      usageError("Delete it? Pass --yes to confirm."),
    );
    const declined = scriptedInputs({
      interactive: true,
      prompter: scriptedPrompter([false]).prompter,
    });
    assert.equal(await declined.confirm("Delete it?"), false);
    declined.printCommand();
    assert.deepEqual(written, []);
  });

  it("asks for a secret without ever printing it, and says how a script gives it", async () => {
    await assert.rejects(
      scriptedInputs().secret("Value of API_KEY?", "Pass --from-file."),
      usageError("Value of API_KEY? Pass --from-file."),
    );
    const { prompter, asked } = scriptedPrompter(["do-not-print"]);
    const inputs = scriptedInputs({
      typed: ["env", "set", "API_KEY"],
      interactive: true,
      prompter,
    });
    const value = await inputs.secret(
      "Value of API_KEY?",
      "Pass --from-file.",
      {
        flag: "--from-file",
        value: "<file-with-the-value>",
      },
    );
    assert.equal(value, "do-not-print");
    assert.equal(asked[0].kind, "secret");
    inputs.printCommand();
    assert.match(
      written[0],
      /singlegate env set API_KEY --from-file <file-with-the-value>/,
    );
    assert.ok(!written.join("").includes("do-not-print"));
  });

  it("says why no single command repeats a run, in place of the command", async () => {
    const inputs = scriptedInputs({
      interactive: true,
      prompter: scriptedPrompter(["one"]).prompter,
    });
    await inputs.secret("Value of A?", "Pass --from-file.");
    inputs.cannotRepeat(
      "Several secrets were typed; no one command repeats this.",
    );
    inputs.printCommand();
    assert.equal(written.length, 1);
    assert.match(written[0], /Several secrets were typed/);
    assert.ok(!written[0].includes("Without questions"));
  });
});
