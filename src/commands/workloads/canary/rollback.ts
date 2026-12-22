import type { Command } from "commander";
import {
  runCommand,
  withStampOptions,
  withKeyOption,
  type WriteOptions,
} from "../../../helpers/common.helpers";
import { settleCanary } from "../../../helpers/workloads.canary.helpers";

/** adds `rollback` to `workloads canary`, and returns it */
export function register(parent: Command): Command {
  return withKeyOption(
    withStampOptions(
      parent
        .command("rollback [workload]")
        .description("Stop the canary; traffic returns to the active release"),
    ),
  ).action((workload: string | undefined, _opts, cmd: Command) =>
    runCommand<WriteOptions>(cmd, { workload }, (inputs, opts) =>
      settleCanary(inputs, "rollback", opts),
    ),
  );
}
