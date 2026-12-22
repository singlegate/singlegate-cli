import type { Command } from "commander";

/** adds the `volumes` group to the program, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("volumes")
    .description("The project's storage: disks and shared storage");
}
