import type { Command } from "commander";
import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { orgTarget } from "../../inputs/targets";
import { printList } from "../../output/print";
import { runCommand, type CommandOptions } from "../../helpers/common.helpers";

/** the organization's regions */
async function listRegions(
  inputs: CommandInputs,
  opts: CommandOptions,
): Promise<void> {
  const { api } = inputs;
  const orgSlug = await orgTarget(inputs);
  const regions = expectStatus(
    await api.GET("/v1/organizations/{orgSlug}/regions", {
      params: { path: { orgSlug } },
    }),
    200,
  );
  printList(
    regions,
    Boolean(opts.json),
    (region) => ({
      slug: region.slug,
      cloud: region.cloudProvider,
      location: region.location,
    }),
    [
      ["slug", "region"],
      ["cloud", "cloud"],
      ["location", "location"],
    ],
  );
}

/** adds `list` to `regions`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("list", { isDefault: true })
    .description("List the organization's regions")
    .option("--org <slug>", "organization")
    .action((_opts, cmd: Command) => runCommand(cmd, {}, listRegions));
}
