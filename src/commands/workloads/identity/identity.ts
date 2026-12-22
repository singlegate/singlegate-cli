import type { Command } from "commander";

/** adds the `identity` group to `workloads`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("identity")
    .description(
      "A workload's identities: tokens your clouds trust in place of stored keys",
    );
}
