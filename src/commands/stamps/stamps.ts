import type { Command } from "commander";

/** adds the `stamps` group to the program, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("stamps")
    .description(
      "Stamps: one environment in one region, on one or more of its clouds. Workloads, databases and volumes live in a stamp",
    );
}
