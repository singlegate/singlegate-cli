import type { Command } from "commander";

/** adds the `workloads` group to the program, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("workloads")
    .description(
      "The project's workloads, per stamp; a command takes a workload by its name",
    );
}
