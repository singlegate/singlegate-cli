import type { Command } from "commander";
import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { orgTarget } from "../../inputs/targets";
import { printList } from "../../output/print";
import {
  runCommand,
  type CommandOptions,
  stampCloudNames,
} from "../../helpers/common.helpers";

/** the organization's own stamps, with the teams granted each */
async function listStamps(
  inputs: CommandInputs,
  opts: CommandOptions,
): Promise<void> {
  const { api } = inputs;
  const orgSlug = await orgTarget(inputs);
  const stamps = expectStatus(
    await api.GET("/v1/organizations/{orgSlug}/stamps", {
      params: { path: { orgSlug } },
    }),
    200,
  );
  printList(
    stamps,
    Boolean(opts.json),
    (stamp) => ({
      slug: stamp.slug,
      environment: stamp.environment.slug,
      region: stamp.region.slug,
      cloud: stampCloudNames(stamp),
      teams: stamp.teams.map((team) => team.name).join(", "),
    }),
    [
      ["slug", "stamp"],
      ["environment", "environment"],
      ["region", "region"],
      ["cloud", "cloud"],
      ["teams", "teams"],
    ],
  );
}

/** adds `list` to `stamps`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("list", { isDefault: true })
    .description("List the organization's own stamps, with their teams")
    .option("--org <slug>", "organization")
    .action((_opts, cmd: Command) => runCommand(cmd, {}, listStamps));
}
