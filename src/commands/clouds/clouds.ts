import type { Command } from "commander";

/** adds the `clouds` group to the program, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("clouds")
    .description("Your organization's private clouds, which run its stamps");
}
