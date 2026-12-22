import type { Command } from "commander";
import { listPrivateClouds } from "../../api/privateClouds";
import type { CommandInputs } from "../../inputs/commandInputs";
import { orgTarget } from "../../inputs/targets";
import { printList } from "../../output/print";
import { runCommand, type CommandOptions } from "../../helpers/common.helpers";

/** the organization's private clouds, with the slug `stamps create --private-cloud` takes */
async function listClouds(
  inputs: CommandInputs,
  opts: CommandOptions,
): Promise<void> {
  const orgSlug = await orgTarget(inputs);
  printList(
    await listPrivateClouds(inputs.api, orgSlug),
    Boolean(opts.json),
    (cloud) => ({
      slug: cloud.slug,
      name: cloud.name,
      provider: cloud.cloudProvider,
      location: cloud.region,
      status: cloud.status,
    }),
    [
      ["slug", "private cloud"],
      ["name", "name"],
      ["provider", "provider"],
      ["location", "location"],
      ["status", "status"],
    ],
  );
}

/** adds `list` to `clouds`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("list", { isDefault: true })
    .description(
      "List your organization's private clouds, which run its stamps (`singlegate stamps create --private-cloud <slug>`)",
    )
    .option("--org <slug>", "organization")
    .action((_opts, cmd: Command) => runCommand(cmd, {}, listClouds));
}
