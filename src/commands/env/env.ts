import type { Command } from "commander";

/** adds the `env` group to the program, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("env")
    .description(
      "Environment variables, set for the organization, a team, a project, a stamp or a workload; the narrowest wins",
    );
}
