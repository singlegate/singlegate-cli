import type { Command } from "commander";
import { RUN_ARGUMENTS_HELP } from "../../../constants/runs";
import type { CommandInputs } from "../../../inputs/commandInputs";
import { printJson } from "../../../output/print";
import {
  withStampOptions,
  type CommandOptions,
} from "../../../helpers/common.helpers";
import {
  readWorkloadRun,
  runInfoRows,
  workloadRunTarget,
  runOnWorkloadRun,
} from "../../../helpers/workloads.runs.helpers";

/** one run: its command, status, exit code and times */
async function runInfo(
  inputs: CommandInputs,
  opts: CommandOptions,
): Promise<void> {
  const target = await workloadRunTarget(inputs);
  const run = await readWorkloadRun(inputs.api, target);
  if (opts.json) {
    printJson(run);
    return;
  }
  for (const [label, value] of runInfoRows(run, new Date())) {
    process.stdout.write(`${label.padEnd(12)} ${value ?? "—"}\n`);
  }
}

/** adds `info` to `workloads runs`, and returns it */
export function register(parent: Command): Command {
  return withStampOptions(
    parent
      .command("info [workload] [run]")
      .description(
        "Show one of a workload's one-off runs, by its id: its command, status, exit code and times",
      )
      .addHelpText("after", RUN_ARGUMENTS_HELP),
  ).action(
    (
      workload: string | undefined,
      run: string | undefined,
      _opts,
      cmd: Command,
    ) => runOnWorkloadRun(cmd, workload, run, runInfo),
  );
}
