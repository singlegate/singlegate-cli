import type { Command } from "commander";
import { info, printJson } from "../../output/print";
import { textChoice } from "../../inputs/choice";
import type { CommandInputs } from "../../inputs/commandInputs";
import { defineInput } from "../../inputs/input";
import {
  parseVersionNumber,
  resolveVariableScope,
  type VariableScope,
  type ScopeOptions,
  withScopeOptions,
} from "../../helpers/env.helpers";
import { runCommand } from "../../helpers/common.helpers";
import { HISTORY_LIMIT } from "../../constants/variables";

/** one of a level's versions that still holds its values, to destroy */
const versionToDestroy = (scope: VariableScope) =>
  defineInput({
    name: "version",
    noun: "version",
    question: `Destroy which version of ${scope.label}'s variables?`,
    needs: [],
    choices: async () =>
      (await scope.list(HISTORY_LIMIT)).map((version) =>
        textChoice(
          String(version.version),
          `version ${version.version}, saved ${version.createdAt}`,
          version.destroyedAt ? "already destroyed" : undefined,
        ),
      ),
    none: () => `${scope.label} has no version to destroy.`,
  });

/**
 * destroys an older version of a level's variables: its values are wiped, the version stays in the history.
 * The API refuses the latest (save a new version first) and needs Update
 */
async function destroyVersion(
  inputs: CommandInputs,
  opts: ScopeOptions,
): Promise<void> {
  const scope = await resolveVariableScope(inputs, opts);
  const version = parseVersionNumber(
    (await inputs.resolve(versionToDestroy(scope))).version,
  );
  const destroyed = await scope.destroy(version);
  if (opts.json) {
    printJson(destroyed);
    return;
  }
  info(
    `Destroyed version ${destroyed.version} of ${scope.label}'s variables. Its values are gone; it stays in the history.`,
  );
}

/** adds `destroy-version` to `env`, and returns it */
export function register(parent: Command): Command {
  return withScopeOptions(
    parent
      .command("destroy-version [version]")
      .description(
        "Wipe an older version's values, secrets included, keeping it in the history (needs Update; not the latest)",
      ),
  ).action((version: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { version }, destroyVersion),
  );
}
