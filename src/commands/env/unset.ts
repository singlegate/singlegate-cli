import type { Command } from "commander";
import { info } from "../../output/print";
import { textChoice } from "../../inputs/choice";
import type { CommandInputs } from "../../inputs/commandInputs";
import { defineInput } from "../../inputs/input";
import { runCommand } from "../../helpers/common.helpers";
import {
  resolveVariableScope,
  type ScopeOptions,
  withScopeOptions,
  currentVariables,
  notSetHere,
} from "../../helpers/env.helpers";

/** the variables a level sets itself, to choose which to remove */
const namesToUnset = (names: string[], label: string) =>
  defineInput({
    name: "names",
    noun: "variable",
    question: `Remove which variables from ${label}?`,
    needs: [],
    many: true,
    choices: () => Promise.resolve(names.map((name) => textChoice(name))),
    none: () => `${label} sets no variable itself.`,
  });

async function unsetVariables(
  inputs: CommandInputs,
  opts: ScopeOptions,
): Promise<void> {
  const scope = await resolveVariableScope(inputs, opts);
  const current = await currentVariables(scope);
  const { names } = await inputs.resolve(
    namesToUnset(Object.keys(current.variables), scope.label),
  );
  const missing = names.filter((name) => !(name in current.variables));
  if (missing.length > 0) throw notSetHere(missing, scope);
  for (const name of names) delete current.variables[name];
  const version = await scope.create(current);
  info(
    `Removed ${names.join(", ")} from ${scope.label} in version ${version}. Redeploy for running replicas to drop them.`,
  );
}

/** adds `unset` to `env`, and returns it */
export function register(parent: Command): Command {
  return withScopeOptions(
    parent
      .command("unset [names...]")
      .description(
        "Remove variables a level sets itself (a new version of that level)",
      ),
  ).action((names: string[], _opts, cmd: Command) =>
    runCommand(cmd, { names }, unsetVariables),
  );
}
