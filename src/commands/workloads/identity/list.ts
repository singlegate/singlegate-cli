import type { Command } from "commander";
import {
  workloadIdentityVariableNames,
  listIdentities,
} from "../../../helpers/workloads.identity.helpers";
import {
  runCommand,
  withWorkloadOptions,
  type CommandOptions,
} from "../../../helpers/common.helpers";
import { printList } from "../../../output/print";
import type { CommandInputs } from "../../../inputs/commandInputs";
import { workloadTarget } from "../../../inputs/targets";

async function list(
  inputs: CommandInputs,
  opts: CommandOptions,
): Promise<void> {
  const { api } = inputs;
  const identities = await listIdentities(api, await workloadTarget(inputs));
  printList(
    identities,
    Boolean(opts.json),
    (identity) => ({
      name: identity.name,
      provider: identity.provider,
      audience: identity.audience,
      variables: workloadIdentityVariableNames(identity).join(", "),
      build: identity.availableAtBuild ? "yes" : "",
    }),
    [
      ["name", "name"],
      ["provider", "provider"],
      ["audience", "audience"],
      ["variables", "variables"],
      ["build", "at build"],
    ],
  );
}

/** adds `list` to `workloads identity`, and returns it */
export function register(parent: Command): Command {
  return withWorkloadOptions(
    parent
      .command("list", { isDefault: true })
      .description("List the workload's identities"),
  ).action((_opts, cmd: Command) => runCommand(cmd, {}, list));
}
