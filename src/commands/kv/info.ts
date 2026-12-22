import type { Command } from "commander";
import { resourceStatusText } from "../../output/resourceStatusText";
import { MACHINE_TIER_LABELS } from "../../constants/labels";
import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { KV_STORE } from "../../inputs/resources";
import { stampTarget } from "../../inputs/targets";
import {
  variableConsumersText,
  connectionVariablesErrorRows,
  runCommand,
  withStampOptions,
  type CommandOptions,
} from "../../helpers/common.helpers";
import { MIB_PER_GB } from "../../constants/units";
import { printJson } from "../../output/print";

async function kvStoreInfo(
  inputs: CommandInputs,
  opts: CommandOptions,
): Promise<void> {
  const { api } = inputs;
  const { slug } = (await inputs.resolve(KV_STORE)).store;
  const params = { ...(await stampTarget(inputs)), kvStoreSlug: slug };
  const store = expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/kv-stores/{kvStoreSlug}",
      { params: { path: params } },
    ),
    200,
  );
  if (opts.json) {
    printJson(store);
    return;
  }
  const { workloads } = expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/kv-stores/{kvStoreSlug}/variable-consumers",
      { params: { path: params } },
    ),
    200,
  );
  const rows: [string, string | number | null][] = [
    ["Name", store.name],
    ["Prefix", store.envPrefix],
    ["Slug", store.slug],
    ["Mode", store.mode],
    ["Status", resourceStatusText(store, true)],
    ["Memory", `${store.memoryMiB / MIB_PER_GB} GB`],
    ["Machines", MACHINE_TIER_LABELS[store.machineTier]],
    ["HA", store.highAvailability ? "on" : "off"],
    ["Endpoint", store.endpoint],
    ["Workloads", variableConsumersText(workloads)],
    ...connectionVariablesErrorRows(store),
  ];
  for (const [label, value] of rows) {
    process.stdout.write(`${label.padEnd(9)} ${value ?? "—"}\n`);
  }
}

/** adds `info` to `kv`, and returns it */
export function register(parent: Command): Command {
  return withStampOptions(
    parent.command("info [store]").description("Show one store"),
  ).action((store: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { store }, kvStoreInfo),
  );
}
