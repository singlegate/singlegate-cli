import type { Command } from "commander";
import { RUN_ARGUMENTS_HELP } from "../../../constants/runs";
import type { CommandInputs } from "../../../inputs/commandInputs";
import { workloadName } from "../../../inputs/targets";
import { info } from "../../../output/print";
import {
  withStampOptions,
  type CommandOptions,
} from "../../../helpers/common.helpers";
import {
  printRunLog,
  runLogsCommand,
  workloadRunTarget,
  runOnWorkloadRun,
} from "../../../helpers/workloads.runs.helpers";

interface RunLogsOptions extends CommandOptions {
  follow?: boolean;
}

/** prints what a run's command printed; with --follow, keeps printing until the run ends */
async function runLogs(
  inputs: CommandInputs,
  opts: RunLogsOptions,
): Promise<void> {
  const target = await workloadRunTarget(inputs);
  const name = await workloadName(inputs);
  // a followed log stays open, so the command that needs no question is printed now
  inputs.printCommand();
  const complete = await printRunLog(
    inputs.api,
    target,
    name,
    opts,
    Boolean(opts.follow),
  );
  if (!complete) {
    info(
      `The run has not ended; follow its output with \`${runLogsCommand(name, target.workloadRunId)}\`.`,
    );
  }
}

/** adds `logs` to `workloads runs`, and returns it */
export function register(parent: Command): Command {
  return withStampOptions(
    parent
      .command("logs [workload] [run]")
      .description(
        "Print what a one-off run's command printed, by the run's id (needs the logs permission)",
      )
      .addHelpText("after", RUN_ARGUMENTS_HELP),
  )
    .option("-f, --follow", "keep printing new output until the run ends")
    .action(
      (
        workload: string | undefined,
        run: string | undefined,
        _opts,
        cmd: Command,
      ) => runOnWorkloadRun(cmd, workload, run, runLogs),
    );
}
