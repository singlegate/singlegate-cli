import type { Command } from "commander";
import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { projectTarget } from "../../inputs/targets";
import { printJson, printList } from "../../output/print";
import {
  runCommand,
  withProjectOptions,
  type CommandOptions,
} from "../../helpers/common.helpers";

/**
 * the stamps a project may place workloads in: its organization's granted to the project's team, and Singlegate's.
 * Anyone who may view the project may list them, its contributors from outside the team too
 */
async function listProjectStamps(inputs: CommandInputs, opts: CommandOptions) {
  const { api } = inputs;
  const { orgSlug, teamSlug, projectSlug } = await projectTarget(inputs);
  const lists = expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps",
      { params: { path: { orgSlug, teamSlug, projectSlug } } },
    ),
    200,
  );
  if (opts.json) {
    printJson(lists);
    return;
  }
  const rows = [
    ...lists.organization.map((stamp) => ({
      slug: stamp.slug,
      environment: stamp.environment.slug,
      region: stamp.region.slug,
      owner: "yours",
      usable: true,
    })),
    ...lists.platform.map((stamp) => ({
      slug: stamp.slug,
      environment: stamp.environment.slug,
      region: stamp.region.slug,
      owner: "Singlegate",
      usable: stamp.usable,
    })),
  ];
  printList(
    rows,
    false,
    (row) => ({ ...row, usable: row.usable ? "yes" : "no" }),
    [
      ["slug", "stamp"],
      ["environment", "environment"],
      ["region", "region"],
      ["owner", "cloud"],
      ["usable", "usable"],
    ],
  );
}

/** adds `available` to `stamps`, and returns it */
export function register(parent: Command): Command {
  return withProjectOptions(
    parent
      .command("available")
      .description(
        "List the stamps a project may place workloads in: yours granted to its team, and Singlegate's",
      ),
  ).action((_opts, cmd: Command) => runCommand(cmd, {}, listProjectStamps));
}
