import type { Command } from "commander";

/** adds the `clouds` group to `stamps`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("clouds")
    .description("The private clouds that serve a stamp");
}
