import type { Command } from "commander";
import {
  runCommand,
  withStampOptions,
  withKeyOption,
  type WriteOptions,
} from "../../../helpers/common.helpers";
import { settleCanary } from "../../../helpers/workloads.canary.helpers";

/** adds `promote` to `workloads canary`, and returns it */
export function register(parent: Command): Command {
  return withKeyOption(
    withStampOptions(
      parent
        .command("promote [workload]")
        .description("Send all traffic to the canary"),
    ),
  ).action((workload: string | undefined, _opts, cmd: Command) =>
    runCommand<WriteOptions>(cmd, { workload }, (inputs, opts) =>
      settleCanary(inputs, "promote", opts),
    ),
  );
}
