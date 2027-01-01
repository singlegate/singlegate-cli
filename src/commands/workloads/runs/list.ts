import type { Command } from "commander";
import { expectStatus } from "../../../api/client";
import { RUNS_LISTED } from "../../../constants/runs";
import type { CommandInputs } from "../../../inputs/commandInputs";
import { workloadTarget } from "../../../inputs/targets";
import { printList } from "../../../output/print";
import {
  runCommand,
  withStampOptions,
  type CommandOptions,
} from "../../../helpers/common.helpers";
import { RUN_COLUMNS, runRow } from "../../../helpers/workloads.runs.helpers";

/** the workload's newest one-off runs, newest first */
async function listRuns(
  inputs: CommandInputs,
  opts: CommandOptions,
): Promise<void> {
  const { api } = inputs;
  const params = await workloadTarget(inputs);
  const page = expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/runs",
      { params: { path: params, query: { limit: RUNS_LISTED } } },
    ),
    200,
  );
  const now = new Date();
  printList(
    page.data,
    Boolean(opts.json),
    (run) => runRow(run, now),
    RUN_COLUMNS,
  );
}

/** adds `list` to `workloads runs`, and returns it */
export function register(parent: Command): Command {
  return withStampOptions(
    parent
      .command("list [workload]", { isDefault: true })
      .description(
        `List a workload's one-off runs, newest first (its latest ${RUNS_LISTED})`,
      ),
  ).action((workload: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { workload }, listRuns),
  );
}
