import type { Command } from "commander";

/** adds the `tokens` group to the program, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("tokens")
    .description(
      "API tokens that let agents, scripts and CI call the API for you",
    );
}
