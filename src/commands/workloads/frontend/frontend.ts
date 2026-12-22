import type { Command } from "commander";

/** adds the `frontend` group to `workloads`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("frontend")
    .description("Work with frontend workloads served from our edge network");
}
