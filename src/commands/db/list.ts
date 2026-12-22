import type { Command } from "commander";
import { resourceStatusText } from "../../output/resourceStatusText";
import { listAll } from "../../api/listAll";
import type { CommandInputs } from "../../inputs/commandInputs";
import { stampTarget } from "../../inputs/targets";
import { printList } from "../../output/print";
import {
  runCommand,
  withStampOptions,
  type CommandOptions,
} from "../../helpers/common.helpers";

async function listDatabases(
  inputs: CommandInputs,
  opts: CommandOptions,
): Promise<void> {
  const { api } = inputs;
  const params = await stampTarget(inputs);
  const databases = await listAll(
    api,
    "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/databases",
    { params: { path: params } },
  );
  printList(
    databases,
    Boolean(opts.json),
    (database) => ({
      name: database.name,
      slug: database.slug,
      engine: database.engine,
      status: resourceStatusText(database),
      size: database.size,
    }),
    [
      ["name", "name"],
      ["slug", "slug"],
      ["engine", "engine"],
      ["status", "status"],
      ["size", "size"],
    ],
  );
}

/** adds `list` to `db`, and returns it */
export function register(parent: Command): Command {
  return withStampOptions(
    parent
      .command("list", { isDefault: true })
      .description("List the databases"),
  ).action((_opts, cmd: Command) => runCommand(cmd, {}, listDatabases));
}
