import type { Command } from "commander";

/** adds the `db` group to the program, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("db")
    .description(
      "The project's databases; a command takes a database by its name",
    );
}
