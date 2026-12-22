import type { Command } from "commander";

/** adds the `orgs` group to the program, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("orgs")
    .description("List your organizations; create one, or change its settings");
}
