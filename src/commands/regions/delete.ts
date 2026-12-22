import type { Command } from "commander";
import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { ORG } from "../../inputs/context";
import { REGION } from "../../inputs/organization";
import { info } from "../../output/print";
import { runCommand } from "../../helpers/common.helpers";

/** removes a region; the API refuses while it has stamps */
async function deleteRegion(inputs: CommandInputs): Promise<void> {
  const { api } = inputs;
  const { org: orgSlug, region: slug } = await inputs.resolve(ORG, REGION);
  expectStatus(
    await api.DELETE("/v1/organizations/{orgSlug}/regions/{regionSlug}", {
      params: { path: { orgSlug, regionSlug: slug } },
    }),
    204,
  );
  info(`Deleted region ${slug}.`);
}

/** adds `delete` to `regions`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("delete [region]")
    .description("Delete a region (refused while it has stamps)")
    .option("--org <slug>", "organization")
    .action((region: string | undefined, _opts, cmd: Command) =>
      runCommand(cmd, { region }, deleteRegion),
    );
}
