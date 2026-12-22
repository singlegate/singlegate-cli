import type { Command } from "commander";
import {
  databaseUrlVariable,
  describeDatabaseVariables,
} from "../../output/connectionVariables";
import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { DATABASE } from "../../inputs/resources";
import { stampTarget } from "../../inputs/targets";
import {
  identityUpdateBody,
  type IdentityUpdateFlags,
  runCommand,
  withStampOptions,
  type CommandOptions,
} from "../../helpers/common.helpers";
import { info, printJson } from "../../output/print";

/** renames a database, or changes its variable prefix (which restarts its consumers) once confirmed with --yes */
async function updateDatabase(
  inputs: CommandInputs,
  opts: CommandOptions & IdentityUpdateFlags,
): Promise<void> {
  const { api } = inputs;
  const { slug } = (await inputs.resolve(DATABASE)).database;
  const params = { ...(await stampTarget(inputs)), databaseSlug: slug };
  const current = expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/databases/{databaseSlug}",
      { params: { path: params } },
    ),
    200,
  );
  const { workloads } = expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/databases/{databaseSlug}/variable-consumers",
      { params: { path: params } },
    ),
    200,
  );
  const body = identityUpdateBody({
    kind: "database",
    flags: opts,
    current,
    urlVariable: databaseUrlVariable,
    consumers: workloads,
  });
  const updated = expectStatus(
    await api.PATCH(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/databases/{databaseSlug}",
      { params: { path: params }, body },
    ),
    200,
  );
  if (opts.json) {
    printJson(updated);
    return;
  }
  info(
    `Saved: ${updated.name}, variables ${describeDatabaseVariables(updated.envPrefix)}.`,
  );
}

/** adds `update` to `db`, and returns it */
export function register(parent: Command): Command {
  return withStampOptions(
    parent
      .command("update [database]")
      .description(
        "Rename a database, or change its variable prefix (renames the variables its workloads receive)",
      )
      .option("--name <name>", "new display name; never changes the variables")
      .option(
        "--env-prefix <prefix>",
        "new variable prefix, such as SALES for SALES_DATABASE_URL; restarts the workloads that receive them",
      )
      .option("--yes", "confirm a new variable prefix"),
  ).action((database: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { database }, updateDatabase),
  );
}
