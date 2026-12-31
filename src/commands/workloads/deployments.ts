import type { Command } from "commander";
import { expectStatus } from "../../api/client";
import { printList } from "../../output/print";
import type { CommandInputs } from "../../inputs/commandInputs";
import { workloadTarget } from "../../inputs/targets";
import {
  runCommand,
  withStampOptions,
  type CommandOptions,
} from "../../helpers/common.helpers";

async function listDeployments(
  inputs: CommandInputs,
  opts: CommandOptions,
): Promise<void> {
  const { api } = inputs;
  const params = await workloadTarget(inputs);
  const page = expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/deployments",
      { params: { path: params, query: { limit: 20 } } },
    ),
    200,
  );
  printList(
    page.data,
    Boolean(opts.json),
    (deployment) => ({
      id: deployment.id,
      // what it serves, once it is released; until then, where its run stands
      status: deployment.serving ?? deployment.status,
      created: deployment.createdAt,
    }),
    [
      ["id", "deployment"],
      ["status", "status"],
      ["created", "created"],
    ],
  );
}

/** adds `deployments` to `workloads`, and returns it */
export function register(parent: Command): Command {
  return withStampOptions(
    parent
      .command("deployments [workload]")
      .description("List a workload's recent deployments"),
  ).action((workload: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { workload }, listDeployments),
  );
}
