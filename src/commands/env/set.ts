import type { Command } from "commander";
import { readFileSync } from "node:fs";
import { SECRET_VALUE_WAYS } from "../../constants/variables";
import { CliError, EXIT } from "../../errors";
import { info } from "../../output/print";
import type { CommandInputs } from "../../inputs/commandInputs";
import { defineInput } from "../../inputs/input";
import {
  parseAssignments,
  secretAssignments,
  resolveVariableScope,
  type ScopeOptions,
  withScopeOptions,
  currentVariables,
} from "../../helpers/env.helpers";
import { runCommand } from "../../helpers/common.helpers";

/** the variables `env set` stores: KEY=value each, or with --secret the names only */
const ASSIGNMENTS = defineInput({
  name: "variables",
  noun: "variable",
  question:
    "Which variable (KEY=value; with --secret the name only, its value is asked for next)?",
  needs: [],
  many: true,
});

/** what stands for a secret's file in the command printed after its value was typed at the prompt */
const SECRET_FILE_PLACEHOLDER = "<file-with-the-value>";

/** what `env set` takes besides the level */
type SetOptions = ScopeOptions & {
  secret?: boolean;
  fromFile?: string;
  build?: boolean;
};

/**
 * the variables `env set` stores: KEY=value arguments, or with --secret names whose values come from a file, stdin
 * or a hidden prompt, never the command line
 */
async function setAssignments(
  inputs: CommandInputs,
  args: string[],
  opts: SetOptions,
): Promise<Record<string, string>> {
  if (opts.secret) {
    if (args.length > 1) {
      inputs.cannotRepeat(
        "No one command repeats this without questions: give each secret's value with --from-file, one command per secret.",
      );
    }
    return secretAssignments(args, {
      fromFile: opts.fromFile,
      stdinIsTTY: Boolean(process.stdin.isTTY),
      readStdin: () => readFileSync(0, "utf8"),
      ask: (name) =>
        inputs.secret(`Value of ${name}:`, SECRET_VALUE_WAYS, {
          flag: "--from-file",
          value: SECRET_FILE_PLACEHOLDER,
        }),
    });
  }
  if (opts.fromFile !== undefined) {
    throw new CliError(
      "--from-file gives a secret's value; pass it with --secret.",
      EXIT.usage,
    );
  }
  if (opts.build) {
    throw new CliError(
      "--build is for secrets: a variable that is not a secret is always available to builds. Pass it with --secret.",
      EXIT.usage,
    );
  }
  return parseAssignments(args);
}

async function setVariables(
  inputs: CommandInputs,
  opts: SetOptions,
): Promise<void> {
  const { variables } = await inputs.resolve(ASSIGNMENTS);
  const assignments = await setAssignments(inputs, variables, opts);
  const scope = await resolveVariableScope(inputs, opts);
  const current = await currentVariables(scope);
  for (const [name, value] of Object.entries(assignments)) {
    current.variables[name] = {
      value,
      isSecret: Boolean(opts.secret),
      // a variable that is not a secret is always available to builds; a secret only with --build
      availableAtBuild: opts.secret ? Boolean(opts.build) : true,
    };
  }
  const version = await scope.create(current);
  info(
    `Saved ${Object.keys(assignments).join(", ")} as version ${version} of ${scope.label}'s variables. Redeploy for running replicas to receive them.`,
  );
}

/** adds `set` to `env`, and returns it */
export function register(parent: Command): Command {
  return withScopeOptions(
    parent
      .command("set [variables...]")
      .description(
        "Set KEY=value variables at a level (a new version of that level). With --secret pass names only: the values come from --from-file, stdin or a hidden prompt",
      )
      .option(
        "--secret",
        "store secrets: pass NAME only, never NAME=value on the command line",
      )
      .option(
        "--from-file <path>",
        "with --secret: the one secret's value is this file's content (a final newline dropped)",
      )
      .option(
        "--build",
        "with --secret: also expose them to builds, a pull request's included (a variable that is not a secret always is)",
      ),
  ).action((variables: string[], _opts, cmd: Command) =>
    runCommand(cmd, { variables }, setVariables),
  );
}
