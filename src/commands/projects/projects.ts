import type { Command } from "commander";

/** adds the `projects` group to the program, and returns it */
export function register(parent: Command): Command {
  return parent.command("projects").description("The organization's projects");
}
