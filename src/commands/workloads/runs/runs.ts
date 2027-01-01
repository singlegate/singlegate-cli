import type { Command } from "commander";

/** adds the `runs` group to `workloads`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("runs")
    .description(
      "A workload's one-off runs (`singlegate workloads run`): list them, read their output, stop one",
    );
}
