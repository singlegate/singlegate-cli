import type { Command } from "commander";
import type { CommandInputs } from "../../../inputs/commandInputs";
import { printJson } from "../../../output/print";
import {
  runCommand,
  withStampOptions,
  type CommandOptions,
} from "../../../helpers/common.helpers";
import {
  readWorkloadRun,
  runInfoRows,
  workloadRunTarget,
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
      ),
  ).action(
    (
      workload: string | undefined,
      run: string | undefined,
      _opts,
      cmd: Command,
    ) => runCommand(cmd, { workload, run }, runInfo),
  );
}
