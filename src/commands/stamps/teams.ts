import type { Command } from "commander";
import {
  collect,
  apiBody,
  runCommand,
  type CommandOptions,
} from "../../helpers/common.helpers";

import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { ORG } from "../../inputs/context";
import { ORG_STAMP, TEAMS } from "../../inputs/organization";
import { info, printJson } from "../../output/print";

/**
 * sets exactly which teams may use a stamp: each --team, or --no-team for none. With neither, the teams are asked
 * for, or named as missing: leaving the flag out never means "no team"
 */
async function setStampTeams(
  inputs: CommandInputs,
  opts: CommandOptions & { team: string[] | false },
): Promise<void> {
  const { api } = inputs;
  const { org: orgSlug, stamp: slug } = await inputs.resolve(ORG, ORG_STAMP);
  const teams = opts.team === false ? [] : (await inputs.resolve(TEAMS)).teams;
  const stamp = expectStatus(
    await api.PUT("/v1/organizations/{orgSlug}/stamps/{stampSlug}/teams", {
      params: { path: { orgSlug, stampSlug: slug } },
      body: apiBody<"putStampTeams">({ teams }),
    }),
    200,
  );
  if (opts.json) {
    printJson(stamp);
    return;
  }
  const granted = stamp.teams.map((team) => team.slug).join(", ");
  info(
    granted
      ? `${stamp.slug} is used by: ${granted}.`
      : `No team may use ${stamp.slug}.`,
  );
}

/** adds `teams` to `stamps`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("teams [stamp]")
    .description(
      "Set exactly which teams may use a stamp (replaces the list; removing a team that uses it is refused)",
    )
    .option("--org <slug>", "organization")
    .option("--team <slug>", "a team to grant (repeatable)", collect, [])
    .option("--no-team", "grant no team")
    .action((stamp: string | undefined, _opts, cmd: Command) =>
      runCommand(cmd, { stamp }, setStampTeams),
    );
}
