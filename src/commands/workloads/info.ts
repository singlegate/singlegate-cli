import type { Command } from "commander";
import {
  missingVariablesRows,
  triggersText,
} from "../../helpers/workloads.helpers";
import {
  runCommand,
  withStampOptions,
  type CommandOptions,
} from "../../helpers/common.helpers";
import { resourceStatusText } from "../../output/resourceStatusText";
import { expectStatus } from "../../api/client";
import { printJson } from "../../output/print";
import { MIB_PER_GB, MILLICORES_PER_CPU } from "../../constants/units";
import type { CommandInputs } from "../../inputs/commandInputs";
import { workloadTarget } from "../../inputs/targets";

/** the workload: its source, settings and what runs */
async function workloadInfo(
  inputs: CommandInputs,
  opts: CommandOptions,
): Promise<void> {
  const { api } = inputs;
  const params = await workloadTarget(inputs);
  const workload = expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}",
      { params: { path: params } },
    ),
    200,
  );
  if (opts.json) {
    printJson(workload);
    return;
  }
  const rows: [string, string | number | null][] = [
    ["Name", workload.name],
    ["Slug", workload.slug],
    ["Type", workload.workloadType],
    ["Stamp", workload.stamp.slug],
    ["Status", resourceStatusText(workload, true)],
    ["Health", workload.healthStatus],
    ["Repository", workload.repoFullName],
    ["Branch", workload.branch],
    ["Auto deploy", workload.autoDeploy ? "on" : "off"],
    ["Triggers", triggersText(workload.buildTriggers)],
    ["Port", workload.port],
    ["Replicas", workload.replicas],
    ["CPU", workload.cpuRequest / MILLICORES_PER_CPU],
    ["Memory (GB)", workload.memoryRequest / MIB_PER_GB],
    ["Machines", workload.machineTier],
    ["Build size", workload.buildSize],
    ["Public URL", workload.endpoints?.public ?? null],
    ["Last deploy", workload.lastDeployedAt ?? null],
    ...missingVariablesRows(workload.missingVariableNames),
  ];
  for (const [label, value] of rows) {
    process.stdout.write(`${label.padEnd(12)} ${value ?? "—"}\n`);
  }
}

/** adds `info` to `workloads`, and returns it */
export function register(parent: Command): Command {
  return withStampOptions(
    parent
      .command("info [workload]")
      .description("Show a workload in the stamp"),
  ).action((workload: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { workload }, workloadInfo),
  );
}
