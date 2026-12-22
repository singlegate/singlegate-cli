import type { Command } from "commander";

/** adds the `environments` group to the program, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("environments")
    .description(
      "The organization's environments (staging, production, …): protection, who deploys and suggested branch",
    );
}
