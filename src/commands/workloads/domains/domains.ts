import type { Command } from "commander";

/** adds the `domains` group to `workloads`, and returns it */
export function register(parent: Command): Command {
  return parent.command("domains").description("Custom domains of workloads");
}
