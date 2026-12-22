import type { Command } from "commander";
import { expectStatus } from "../../../api/client";
import type { CommandInputs } from "../../../inputs/commandInputs";
import { workloadName, workloadTarget } from "../../../inputs/targets";
import { info, printJson } from "../../../output/print";
import {
  runCommand,
  withStampOptions,
  type CommandOptions,
} from "../../../helpers/common.helpers";

/**
 * removes sites the builder's app deleted from the workload's site zones: their stored pages are cleared at the
 * edge, and their cached site markers purged, so none of their pages is served again
 */
async function removeSites(
  inputs: CommandInputs,
  opts: CommandOptions,
  hosts: string[],
): Promise<void> {
  const { api } = inputs;
  const params = await workloadTarget(inputs);
  const name = await workloadName(inputs);
  const result = expectStatus(
    await api.POST(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/remove-sites",
      { params: { path: params }, body: { hosts } },
    ),
    200,
  );
  if (opts.json) {
    printJson(result);
    return;
  }
  info(
    `Removed ${result.removed} site${result.removed === 1 ? "" : "s"} from ${name}.`,
  );
}

/** adds `remove-sites` to `workloads frontend`, and returns it */
export function register(parent: Command): Command {
  return withStampOptions(
    parent
      .command("remove-sites <workload> <hosts...>")
      .description(
        "Clear deleted sites' stored pages at the edge, e.g. acme.example.com",
      ),
  ).action((workload: string, hosts: string[], _opts, cmd: Command) =>
    // both arguments stay required: an optional workload before a list of hosts could not be told from a host
    runCommand<CommandOptions>(cmd, { workload }, (inputs, opts) =>
      removeSites(inputs, opts, hosts),
    ),
  );
}
