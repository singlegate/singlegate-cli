import type { Command } from "commander";
import { resourceStatusText } from "../../output/resourceStatusText";
import { listAll } from "../../api/listAll";
import { printList } from "../../output/print";
import type { CommandInputs } from "../../inputs/commandInputs";
import { stampTarget } from "../../inputs/targets";
import {
  runCommand,
  withStampOptions,
  type CommandOptions,
} from "../../helpers/common.helpers";

/** the project's workloads in the stamp */
async function listWorkloads(
  inputs: CommandInputs,
  opts: CommandOptions,
): Promise<void> {
  const { api } = inputs;
  const params = await stampTarget(inputs);
  const workloads = await listAll(
    api,
    "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads",
    { params: { path: params } },
  );
  printList(
    workloads,
    Boolean(opts.json),
    (workload) => ({
      slug: workload.slug,
      name: workload.name,
      type: workload.workloadType,
      branch: workload.branch,
      status: resourceStatusText(workload),
      health: workload.healthStatus,
      replicas: workload.replicas,
      // secrets it receives with no value (a copy of a stamp leaves them so): it is not deployed until each is set
      missing: workload.missingVariableNames.join(", "),
    }),
    [
      ["slug", "slug"],
      ["name", "name"],
      ["type", "type"],
      ["branch", "branch"],
      ["status", "status"],
      ["health", "health"],
      ["replicas", "replicas"],
      ["missing", "missing values"],
    ],
  );
}

/** adds `list` to `workloads`, and returns it */
export function register(parent: Command): Command {
  return withStampOptions(
    parent
      .command("list", { isDefault: true })
      .description("List the project's workloads in the stamp"),
  ).action((_opts, cmd: Command) => runCommand(cmd, {}, listWorkloads));
}
