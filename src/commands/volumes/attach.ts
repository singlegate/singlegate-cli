import type { Command } from "commander";

import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { defineInput } from "../../inputs/input";
import { VOLUME } from "../../inputs/resources";
import { workloadName, workloadTarget } from "../../inputs/targets";
import {
  runCommand,
  withStampOptions,
  apiBody,
  printWriteResult,
  sendWrite,
  withIdempotencyKey,
  withKeyOption,
  type WriteOptions,
} from "../../helpers/common.helpers";

/** where a volume mounts in a workload's replicas */
const MOUNT_PATH = defineInput({
  name: "mountPath",
  noun: "mount path",
  question: "Where should it mount (e.g. /data)?",
  needs: [],
});

/** mounts a volume into a workload's containers */
async function attachVolume(
  inputs: CommandInputs,
  opts: WriteOptions,
): Promise<void> {
  const { api } = inputs;
  const params = await workloadTarget(inputs);
  const { volume, mountPath } = await inputs.resolve(VOLUME, MOUNT_PATH);
  const body = apiBody<"createVolumeAttachment">({
    volumeId: volume.id,
    mountPath,
  });
  await withIdempotencyKey(opts, async (key) => {
    const attachment = expectStatus(
      await sendWrite(key, (request) =>
        api.POST(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/volume-attachments",
          { params: { path: params }, body, ...request },
        ),
      ),
      201,
    );
    printWriteResult(
      attachment,
      key,
      opts,
      `Attached ${volume.name} to ${await workloadName(inputs)} at ${mountPath}; it mounts on the workload's next deploy.`,
    );
  });
}

/** adds `attach` to `volumes`, and returns it */
export function register(parent: Command): Command {
  return withKeyOption(
    withStampOptions(
      parent
        .command("attach [volume]")
        .description("Mount a volume into a workload's replicas")
        .option("--workload <name>", "the workload")
        .option("--mount-path <path>", "where it mounts, e.g. /data"),
    ),
  ).action((volume: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { volume }, attachVolume),
  );
}
