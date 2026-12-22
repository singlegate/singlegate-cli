import type { Command } from "commander";
import { resourceStatusText } from "../../output/resourceStatusText";
import { DATABASE_SIZE_DESCRIPTIONS } from "../../constants/labels";
import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { DATABASE } from "../../inputs/resources";
import { stampTarget } from "../../inputs/targets";
import {
  variableConsumersText,
  connectionVariablesErrorRows,
  runCommand,
  withStampOptions,
  type CommandOptions,
} from "../../helpers/common.helpers";
import { printJson } from "../../output/print";

async function databaseInfo(
  inputs: CommandInputs,
  opts: CommandOptions,
): Promise<void> {
  const { api } = inputs;
  const { slug } = (await inputs.resolve(DATABASE)).database;
  const params = { ...(await stampTarget(inputs)), databaseSlug: slug };
  const database = expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/databases/{databaseSlug}",
      { params: { path: params } },
    ),
    200,
  );
  if (opts.json) {
    printJson(database);
    return;
  }
  const { workloads } = expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/databases/{databaseSlug}/variable-consumers",
      { params: { path: params } },
    ),
    200,
  );
  const rows: [string, string | number | null][] = [
    ["Name", database.name],
    ["Prefix", database.envPrefix],
    ["Slug", database.slug],
    ["Engine", database.engine],
    ["Status", resourceStatusText(database, true)],
    ["Size", `${database.size} (${DATABASE_SIZE_DESCRIPTIONS[database.size]})`],
    ["Database", database.dbName],
    ["Workloads", variableConsumersText(workloads)],
    ...connectionVariablesErrorRows(database),
  ];
  for (const [label, value] of rows) {
    process.stdout.write(`${label.padEnd(9)} ${value ?? "—"}\n`);
  }
}

/** adds `info` to `db`, and returns it */
export function register(parent: Command): Command {
  return withStampOptions(
    parent.command("info [database]").description("Show one database"),
  ).action((database: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { database }, databaseInfo),
  );
}
