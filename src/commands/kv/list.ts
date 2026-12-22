import type { Command } from "commander";
import { resourceStatusText } from "../../output/resourceStatusText";
import { listAll } from "../../api/listAll";
import type { CommandInputs } from "../../inputs/commandInputs";
import { stampTarget } from "../../inputs/targets";
import { MIB_PER_GB } from "../../constants/units";
import { printList } from "../../output/print";
import {
  runCommand,
  withStampOptions,
  type CommandOptions,
} from "../../helpers/common.helpers";

async function listKvStores(
  inputs: CommandInputs,
  opts: CommandOptions,
): Promise<void> {
  const { api } = inputs;
  const params = await stampTarget(inputs);
  const stores = await listAll(
    api,
    "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/kv-stores",
    { params: { path: params } },
  );
  printList(
    stores,
    Boolean(opts.json),
    (store) => ({
      slug: store.slug,
      name: store.name,
      mode: store.mode,
      status: resourceStatusText(store),
      memoryGb: store.memoryMiB / MIB_PER_GB,
    }),
    [
      ["slug", "slug"],
      ["name", "name"],
      ["mode", "mode"],
      ["status", "status"],
      ["memoryGb", "memory (GB)"],
    ],
  );
}

/** adds `list` to `kv`, and returns it */
export function register(parent: Command): Command {
  return withStampOptions(
    parent.command("list", { isDefault: true }).description("List the stores"),
  ).action((_opts, cmd: Command) => runCommand(cmd, {}, listKvStores));
}
