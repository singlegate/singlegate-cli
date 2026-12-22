import type { Command } from "commander";
import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { ORG } from "../../inputs/context";
import { ORG_STAMP } from "../../inputs/organization";
import { info } from "../../output/print";
import { runCommand } from "../../helpers/common.helpers";

/** removes a stamp; the API refuses while any project has anything in it */
async function deleteStamp(inputs: CommandInputs): Promise<void> {
  const { api } = inputs;
  const { org: orgSlug, stamp: slug } = await inputs.resolve(ORG, ORG_STAMP);
  expectStatus(
    await api.DELETE("/v1/organizations/{orgSlug}/stamps/{stampSlug}", {
      params: { path: { orgSlug, stampSlug: slug } },
    }),
    204,
  );
  info(`Deleted stamp ${slug}.`);
}

/** adds `delete` to `stamps`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("delete [stamp]")
    .description(
      "Delete a stamp (refused while any project has anything in it)",
    )
    .option("--org <slug>", "organization")
    .action((stamp: string | undefined, _opts, cmd: Command) =>
      runCommand(cmd, { stamp }, deleteStamp),
    );
}
