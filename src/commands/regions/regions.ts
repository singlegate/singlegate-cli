import type { Command } from "commander";

/** adds the `regions` group to the program, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("regions")
    .description(
      "The organization's regions: places it runs in, each tied to one cloud location",
    );
}
