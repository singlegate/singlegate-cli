import type { Command } from "commander";
import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { ORG } from "../../inputs/context";
import { ORG_ENVIRONMENT } from "../../inputs/organization";
import { info } from "../../output/print";
import { runCommand } from "../../helpers/common.helpers";

/** removes an environment; the API refuses while it has stamps or projects run in it */
async function deleteEnvironment(inputs: CommandInputs): Promise<void> {
  const { api } = inputs;
  const { org: orgSlug, environment: slug } = await inputs.resolve(
    ORG,
    ORG_ENVIRONMENT,
  );
  expectStatus(
    await api.DELETE(
      "/v1/organizations/{orgSlug}/environments/{environmentSlug}",
      { params: { path: { orgSlug, environmentSlug: slug } } },
    ),
    204,
  );
  info(`Deleted environment ${slug}.`);
}

/** adds `delete` to `environments`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("delete [environment]")
    .description(
      "Delete an environment (refused while it has stamps or projects run in it)",
    )
    .option("--org <slug>", "organization")
    .action((environment: string | undefined, _opts, cmd: Command) =>
      runCommand(cmd, { environment }, deleteEnvironment),
    );
}
