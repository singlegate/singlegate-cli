import type { Command } from "commander";
import { printJson } from "../../output/print";
import { textChoice } from "../../inputs/choice";
import type { CommandInputs } from "../../inputs/commandInputs";
import { defineInput } from "../../inputs/input";
import { runCommand } from "../../helpers/common.helpers";
import {
  resolveVariableScope,
  type ScopeOptions,
  withScopeOptions,
  latestVersion,
  notSetHere,
} from "../../helpers/env.helpers";

/** one variable a level sets itself, to reveal */
const nameToReveal = (names: string[], label: string) =>
  defineInput({
    name: "name",
    noun: "variable",
    question: `Reveal which variable of ${label}?`,
    needs: [],
    choices: () => Promise.resolve(names.map((name) => textChoice(name))),
    none: () => `${label} sets no variable itself.`,
  });

/** prints one variable's value from the level's latest version, secrets included; audited, needs Update */
async function revealVariable(
  inputs: CommandInputs,
  opts: ScopeOptions,
): Promise<void> {
  const scope = await resolveVariableScope(inputs, opts);
  const latest = await latestVersion(scope);
  const { name } = await inputs.resolve(
    nameToReveal(Object.keys(latest?.variables ?? {}), scope.label),
  );
  if (!latest || !(name in latest.variables)) throw notSetHere([name], scope);
  const values = await scope.reveal(latest.version, [name]);
  if (opts.json) {
    printJson({ name, value: values[name], version: latest.version });
    return;
  }
  process.stdout.write(`${values[name]}\n`);
}

/** adds `reveal` to `env`, and returns it */
export function register(parent: Command): Command {
  return withScopeOptions(
    parent
      .command("reveal [name]")
      .description(
        "Print a variable's value at a level, secrets included (needs Update; recorded in the audit log)",
      ),
  ).action((name: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { name }, revealVariable),
  );
}
