import type { Command } from "commander";

import { VOLUME_BACKUP_RETENTION_DAYS } from "../../constants/apiValues";
import { VOLUME_DEFAULT_BACKUP_RETENTION_DAYS } from "../../constants/volumes";
import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { defineInput } from "../../inputs/input";
import { newResourceStampTarget } from "../../inputs/targets";
import {
  optionalInt,
  runCommand,
  withStampOptions,
  mergeBody,
  apiBody,
  printWriteResult,
  sendWrite,
  withIdempotencyKey,
  withKeyOption,
  printedSchema,
  type BodyOptions,
  withBodyOptions,
  provideFromFile,
} from "../../helpers/common.helpers";

/** a new disk's or shared storage's name */
const VOLUME_NAME = defineInput({
  name: "name",
  noun: "volume name",
  question: "What should it be called?",
  needs: [],
});

/** a new disk's or shared storage's size */
const VOLUME_SIZE = defineInput({
  name: "sizeGib",
  noun: "size",
  question: "How large, in GB?",
  needs: [],
});

interface CreateVolumeOptions extends BodyOptions {
  name?: string;
  sizeGib?: string;
  type?: string;
  deletionProtection?: boolean;
  backupRetentionDays?: string;
}

/**
 * creates a volume from flags (or --file). The API requires a backup retention; the CLI fills in
 * VOLUME_DEFAULT_BACKUP_RETENTION_DAYS when neither the file nor a flag gives one
 */
async function createVolume(
  inputs: CommandInputs,
  opts: CreateVolumeOptions,
): Promise<void> {
  if (await printedSchema(opts, "createVolume")) return;
  const { api } = inputs;
  const project = await newResourceStampTarget(inputs);
  provideFromFile(inputs, { ...opts }, mergeBody(opts.file, {}), [
    { input: VOLUME_NAME, bodyField: "name" },
    { input: VOLUME_SIZE, bodyField: "sizeGiB" },
  ]);
  const { name, sizeGib } = await inputs.resolve(VOLUME_NAME, VOLUME_SIZE);
  const body = apiBody<"createVolume">({
    backupRetentionDays: VOLUME_DEFAULT_BACKUP_RETENTION_DAYS,
    ...mergeBody(opts.file, {
      name,
      sizeGiB: optionalInt(sizeGib, "--size-gib"),
      type: opts.type,
      // commander sets this false for --no-deletion-protection and leaves it true otherwise
      deletionProtection: opts.deletionProtection === false ? false : undefined,
      backupRetentionDays: optionalInt(
        opts.backupRetentionDays,
        "--backup-retention-days",
      ),
    }),
  });
  await withIdempotencyKey(opts, async (key) => {
    const volume = expectStatus(
      await sendWrite(key, (request) =>
        api.POST(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/volumes",
          { params: { path: project }, body, ...request },
        ),
      ),
      201,
    );
    printWriteResult(
      volume,
      key,
      opts,
      `Creating volume ${volume.name} (${volume.slug}).`,
    );
  });
}

/** adds `create` to `volumes`, and returns it */
export function register(parent: Command): Command {
  return withKeyOption(
    withBodyOptions(
      withStampOptions(
        parent
          .command("create")
          .description("Create a disk or shared storage")
          .option("--name <name>", "its name")
          .option("--size-gib <n>", "its size in GB")
          .option(
            "--type <type>",
            "ebs, a disk that attaches to one replica (the default), or efs, shared storage",
          )
          .option(
            "--no-deletion-protection",
            "allow it to be deleted (it is protected by default)",
          )
          .option(
            "--backup-retention-days <days>",
            `days each daily backup is kept: ${VOLUME_BACKUP_RETENTION_DAYS.join(", ")} (${VOLUME_DEFAULT_BACKUP_RETENTION_DAYS} when not given)`,
          ),
      ),
    ),
  ).action((_opts, cmd: Command) => runCommand(cmd, {}, createVolume));
}
