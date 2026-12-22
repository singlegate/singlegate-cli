import type { Command } from "commander";
import { expectStatus } from "../../api/client";
import { writeProjectLink } from "../../context/projectLink";
import { info } from "../../output/print";
import type { CommandInputs } from "../../inputs/commandInputs";
import { runEnvironment } from "../../environment/runEnvironment";
import {
  ORG,
  PROJECT,
  PROJECT_STAMP,
  PROJECT_TEAM,
} from "../../inputs/context";
import { defineInput } from "../../inputs/input";
import {
  runCommand,
  withProjectNameOptions,
  type CommandOptions,
} from "../../helpers/common.helpers";

/** the organization a directory is linked to: named or chosen now, never the one an earlier link or default holds */
const LINK_ORG = defineInput({ ...ORG, stored: undefined });

/**
 * the project a directory is linked to, by name: named or chosen now, never an earlier link's; the only one is taken
 */
const LINK_PROJECT = defineInput({
  ...PROJECT,
  needs: [LINK_ORG, PROJECT_TEAM],
  stored: undefined,
  takeOnly: true,
});

/** the stamp a link records for a project that runs in several: named or chosen now, never an earlier link's */
const LINK_STAMP = defineInput({
  ...PROJECT_STAMP,
  needs: [LINK_ORG, LINK_PROJECT],
  stored: undefined,
});

/**
 * the stamp a link records: --stamp, else the one the person picks when the project runs in several. A project in one
 * stamp (or none yet) needs none recorded, so commands keep asking once it runs in a second. With nobody to ask, a
 * project in several needs --stamp
 */
async function linkedStamp(
  inputs: CommandInputs,
  project: { orgSlug: string; teamSlug: string; projectSlug: string },
  opts: CommandOptions,
): Promise<string | undefined> {
  if (!opts.stamp) {
    const running = expectStatus(
      await inputs.api.GET(
        "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/running-stamps",
        { params: { path: project } },
      ),
      200,
    );
    if (running.length <= 1) return undefined;
  }
  return (await inputs.resolve(LINK_ORG, LINK_PROJECT, LINK_STAMP)).stamp;
}

async function link(
  inputs: CommandInputs,
  opts: CommandOptions,
): Promise<void> {
  const { org: orgSlug, project } = await inputs.resolve(
    LINK_ORG,
    LINK_PROJECT,
  );
  const stamp = await linkedStamp(
    inputs,
    { orgSlug, teamSlug: project.teamSlug, projectSlug: project.slug },
    opts,
  );
  const path = writeProjectLink(process.cwd(), runEnvironment(), {
    org: orgSlug,
    project: project.slug,
    ...(stamp ? { stamp } : {}),
  });
  const where = stamp ? `, stamp ${stamp}` : "";
  info(
    `Linked this directory to project ${project.name} of organization ${orgSlug}${where} on ${runEnvironment()} in ${path}.`,
  );
}

/** adds `link` to `projects`, and returns it */
export function register(parent: Command): Command {
  const command = parent
    .command("link")
    .description(
      "Link this directory to a project, so commands here need no --org or --project",
    )
    .option("--org <slug>", "organization");
  return withProjectNameOptions(command)
    .option(
      "--stamp <slug>",
      "the stamp commands here act on, e.g. staging.us-east (asked for when the project runs in several)",
    )
    .action((_opts, cmd: Command) => runCommand(cmd, {}, link));
}
