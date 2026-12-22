import type { Command } from "commander";
import { expectStatus } from "../../../api/client";
import type { CommandInputs } from "../../../inputs/commandInputs";
import { workloadName } from "../../../inputs/targets";
import {
  printWriteResult,
  runCommand,
  sendWrite,
  withIdempotencyKey,
  withKeyOption,
  withStampOptions,
  type WriteOptions,
} from "../../../helpers/common.helpers";
import {
  runCancelLine,
  workloadRunTarget,
} from "../../../helpers/workloads.runs.helpers";

/** asks a run to stop: its command receives SIGTERM, then is killed, and the run ends canceled */
async function cancelRun(
  inputs: CommandInputs,
  opts: WriteOptions,
): Promise<void> {
  const { api } = inputs;
  const target = await workloadRunTarget(inputs);
  const name = await workloadName(inputs);

  await withIdempotencyKey(opts, async (key) => {
    const run = expectStatus(
      await sendWrite(key, (request) =>
        api.POST(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/runs/{workloadRunId}/cancel",
          { params: { path: target }, ...request },
        ),
      ),
      200,
    );
    printWriteResult(run, key, opts, runCancelLine(run, name));
  });
}

/** adds `cancel` to `workloads runs`, and returns it */
export function register(parent: Command): Command {
  return withKeyOption(
    withStampOptions(
      parent
        .command("cancel [workload] [run]")
        .description(
          "Stop a one-off run that has not ended, by its id (needs deploy access)",
        ),
    ),
  ).action(
    (
      workload: string | undefined,
      run: string | undefined,
      _opts,
      cmd: Command,
    ) => runCommand(cmd, { workload, run }, cancelRun),
  );
}
