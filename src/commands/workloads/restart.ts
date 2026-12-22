import type { Command } from "commander";
import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { workloadName, workloadTarget } from "../../inputs/targets";
import {
  runCommand,
  withStampOptions,
  printWriteResult,
  sendWrite,
  withIdempotencyKey,
  withKeyOption,
  type WriteOptions,
} from "../../helpers/common.helpers";

/** restarts the workload's replicas one at a time, with no new release */
async function restart(
  inputs: CommandInputs,
  opts: WriteOptions,
): Promise<void> {
  const { api } = inputs;
  const params = await workloadTarget(inputs);
  const name = await workloadName(inputs);

  await withIdempotencyKey(opts, async (key) => {
    const restarted = expectStatus(
      await sendWrite(key, (request) =>
        api.POST(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/restart",
          { params: { path: params }, ...request },
        ),
      ),
      200,
    );
    printWriteResult(
      restarted,
      key,
      opts,
      `Restarting ${name}: its replicas are replaced one at a time and read the current variables.`,
    );
  });
}

/** adds `restart` to `workloads`, and returns it */
export function register(parent: Command): Command {
  return withKeyOption(
    withStampOptions(
      parent
        .command("restart [workload]")
        .description(
          "Restart a service, worker or server-rendered frontend: its replicas are replaced one at a time, with no new release",
        )
        .addHelpText(
          "after",
          "\nThe new replicas read the current environment variables, those of the stamp's databases and stores\n" +
            "included, so a restart applies a changed variable without a deploy. A static frontend and a scheduled\n" +
            "job keep nothing running to restart.",
        ),
    ),
  ).action((workload: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { workload }, restart),
  );
}
