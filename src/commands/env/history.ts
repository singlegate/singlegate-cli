import type { Command } from "commander";
import { printList } from "../../output/print";
import type { CommandInputs } from "../../inputs/commandInputs";
import { runCommand } from "../../helpers/common.helpers";
import {
  resolveVariableScope,
  type ScopeOptions,
  withScopeOptions,
} from "../../helpers/env.helpers";
import { HISTORY_LIMIT } from "../../constants/variables";

async function history(
  inputs: CommandInputs,
  opts: ScopeOptions,
): Promise<void> {
  const scope = await resolveVariableScope(inputs, opts);
  printList(
    await scope.list(HISTORY_LIMIT),
    Boolean(opts.json),
    (version) => ({
      version: version.version,
      created: version.createdAt,
      by: version.createdBy,
      destroyed: version.destroyedAt ?? "",
      missing: version.missingSecretNames.join(", "),
    }),
    [
      ["version", "version"],
      ["created", "created"],
      ["by", "by"],
      ["destroyed", "destroyed"],
      ["missing", "missing values"],
    ],
  );
}

/** adds `history` to `env`, and returns it */
export function register(parent: Command): Command {
  return withScopeOptions(
    parent.command("history").description("List a level's variable versions"),
  ).action((_opts, cmd: Command) => runCommand(cmd, {}, history));
}
