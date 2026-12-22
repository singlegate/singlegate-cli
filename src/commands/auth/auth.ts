import type { Command } from "commander";

/** adds the `auth` group to the program, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("auth")
    .description("Sign in and out, and show the signed-in account");
}
