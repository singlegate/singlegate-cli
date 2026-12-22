import type { Command } from "commander";
import { expectStatus } from "../../api/client";
import { runEnvironment } from "../../environment/runEnvironment";
import { readDefaultOrg } from "../../config/store";
import { printList } from "../../output/print";
import type { CommandInputs } from "../../inputs/commandInputs";
import { runCommand, type GlobalOptions } from "../../helpers/common.helpers";

async function listOrgs(
  inputs: CommandInputs,
  opts: GlobalOptions,
): Promise<void> {
  const { api } = inputs;
  const me = expectStatus(await api.GET("/v1/me"), 200);
  const defaultOrg = readDefaultOrg(runEnvironment());
  printList(
    me.organizations,
    Boolean(opts.json),
    (org) => ({
      slug: org.slug,
      name: org.name,
      default: org.slug === defaultOrg ? "yes" : "",
    }),
    [
      ["slug", "slug"],
      ["name", "name"],
      ["default", "default"],
    ],
  );
}

/** adds `list` to `orgs`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("list", { isDefault: true })
    .description("List your organizations")
    .action((_opts, cmd: Command) => runCommand(cmd, {}, listOrgs));
}
