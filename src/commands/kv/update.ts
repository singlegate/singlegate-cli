import type { Command } from "commander";
import { describeKvStoreVariables } from "../../output/connectionVariables";
import { MACHINE_TIER_LABELS } from "../../constants/labels";
import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { KV_STORE } from "../../inputs/resources";
import { stampTarget } from "../../inputs/targets";
import { MACHINE_TIER_FLAG_HELP } from "../../constants/machines";
import {
  kvStoreUpdateBody,
  type KvStoreUpdateFlags,
} from "../../helpers/kv.helpers";
import {
  runCommand,
  withStampOptions,
  type CommandOptions,
} from "../../helpers/common.helpers";
import { info, printJson } from "../../output/print";

/**
 * renames a store, changes its variable prefix (which restarts its consumers) once confirmed with --yes, or moves it
 * onto another machine tier (which restarts the store)
 */
async function updateKvStore(
  inputs: CommandInputs,
  opts: CommandOptions & KvStoreUpdateFlags,
): Promise<void> {
  const { api } = inputs;
  const { slug } = (await inputs.resolve(KV_STORE)).store;
  const params = { ...(await stampTarget(inputs)), kvStoreSlug: slug };
  const current = expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/kv-stores/{kvStoreSlug}",
      { params: { path: params } },
    ),
    200,
  );
  const { workloads } = expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/kv-stores/{kvStoreSlug}/variable-consumers",
      { params: { path: params } },
    ),
    200,
  );
  const body = kvStoreUpdateBody({
    flags: opts,
    current,
    consumers: workloads,
  });
  const updated = expectStatus(
    await api.PATCH(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/kv-stores/{kvStoreSlug}",
      { params: { path: params }, body },
    ),
    200,
  );
  if (opts.json) {
    printJson(updated);
    return;
  }
  info(
    `Saved: ${updated.name}, variables ${describeKvStoreVariables(updated.envPrefix)}.`,
  );
  if (body.machineTier !== undefined) {
    info(
      `Machines: ${MACHINE_TIER_LABELS[updated.machineTier]}. The store restarts to move onto them.`,
    );
  }
}

/** adds `update` to `kv`, and returns it */
export function register(parent: Command): Command {
  return withStampOptions(
    parent
      .command("update [store]")
      .description(
        "Rename a store, change its variable prefix (renames the variables its workloads receive), or change the machines it runs on (restarts the store)",
      )
      .option("--name <name>", "new display name; never changes the variables")
      .option(
        "--env-prefix <prefix>",
        "new variable prefix, such as JOBS for JOBS_REDIS_URL; restarts the workloads that receive them",
      )
      .option("--yes", "confirm a new variable prefix")
      .option("--machine-tier <tier>", MACHINE_TIER_FLAG_HELP),
  ).action((store: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { store }, updateKvStore),
  );
}
