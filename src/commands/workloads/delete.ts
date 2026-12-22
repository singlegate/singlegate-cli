import type { Command } from "commander";
import { expectStatus } from "../../api/client";
import { CliError, EXIT } from "../../errors";
import type { CommandInputs } from "../../inputs/commandInputs";
import { workloadName, workloadTarget } from "../../inputs/targets";
import { info, printJson } from "../../output/print";
import {
  runCommand,
  withStampOptions,
  type CommandOptions,
} from "../../helpers/common.helpers";

/**
 * deletes the workload: a removal deployment that deletes what it runs, its domains, identities and images. 204: it
 * was already gone
 */
async function deleteWorkload(
  inputs: CommandInputs,
  opts: CommandOptions,
): Promise<void> {
  const { api } = inputs;
  const params = await workloadTarget(inputs);
  const name = await workloadName(inputs);
  if (
    !(await inputs.confirm(
      `Delete ${name} from ${params.stampSlug}? What it runs, its domains, identities and images are deleted.`,
    ))
  ) {
    info("Not deleted.");
    return;
  }
  const result = await api.DELETE(
    "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}",
    { params: { path: params } },
  );
  if (result.response.status === 204) {
    info(`There is no ${name} in ${params.stampSlug}; nothing to delete.`);
    return;
  }
  const deployment = expectStatus(result, 202);
  if (deployment === null) {
    throw new CliError(
      "The platform API accepted the delete without naming its deployment.",
      EXIT.failure,
    );
  }
  if (opts.json) {
    printJson(deployment);
    return;
  }
  info(
    `Deleting ${name} from ${params.stampSlug} (deployment ${deployment.id}): what it runs, its domains, identities and images go.`,
  );
}

/** adds `delete` to `workloads`, and returns it */
export function register(parent: Command): Command {
  return withStampOptions(
    parent
      .command("delete [workload]")
      .description(
        "Delete the workload: what it runs, its domains, identities and images",
      )
      .option("--yes", "delete without asking"),
  ).action((workload: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { workload }, deleteWorkload),
  );
}
