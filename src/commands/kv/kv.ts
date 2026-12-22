import type { Command } from "commander";

/** adds the `kv` group to the program, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("kv")
    .description(
      "The project's KV stores; a command takes a store by its name",
    );
}
