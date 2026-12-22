import type { Command } from "commander";

/** adds the `canary` group to `workloads`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("canary")
    .description("Finish a canary release of a service or frontend");
}
