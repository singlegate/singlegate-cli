import type { Command } from "commander";
import { expectStatus } from "../../api/client";
import { info, printJson, printList } from "../../output/print";
import type { CommandInputs } from "../../inputs/commandInputs";
import { workloadName, workloadTarget } from "../../inputs/targets";
import {
  runCommand,
  withWorkloadOptions,
  type CommandOptions,
} from "../../helpers/common.helpers";
import { sourceText, valueText } from "../../helpers/env.helpers";

/**
 * every variable the workload receives in its stamp, with its value (secrets masked), the level
 * that set it, and the broader levels it overrides, so no override is invisible
 */
async function listEffective(
  inputs: CommandInputs,
  opts: CommandOptions,
): Promise<void> {
  const { api } = inputs;
  const params = await workloadTarget(inputs);
  const effective = expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/effective-variables",
      { params: { path: params } },
    ),
    200,
  );
  if (opts.json) {
    printJson(effective);
    return;
  }
  info(`${await workloadName(inputs)} in ${effective.stamp.slug}:`);
  printList(
    effective.variables,
    false,
    (variable) => ({
      name: variable.name,
      value: valueText(variable),
      source: sourceText(variable.source),
      overrides: variable.shadowed.map(sourceText).join(", "),
      build: variable.availableAtBuild ? "yes" : "",
    }),
    [
      ["name", "name"],
      ["value", "value"],
      ["source", "set at"],
      ["overrides", "overrides"],
      ["build", "at build"],
    ],
  );
}

/** adds `list` to `env`, and returns it */
export function register(parent: Command): Command {
  return withWorkloadOptions(
    parent
      .command("list", { isDefault: true })
      .description(
        "List the variables a workload receives in a stamp: each value, the level that set it, and what it overrides",
      ),
  ).action((_opts, cmd: Command) => runCommand(cmd, {}, listEffective));
}
