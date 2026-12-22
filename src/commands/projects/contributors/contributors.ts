import type { Command } from "commander";

/** adds the `contributors` group to `projects`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("contributors")
    .description(
      "Members' roles in a project (a contributor need not be on the project's team)",
    );
}
