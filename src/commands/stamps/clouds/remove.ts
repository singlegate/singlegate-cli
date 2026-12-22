import type { Command } from "commander";
import { expectStatus } from "../../../api/client";
import type { CommandInputs } from "../../../inputs/commandInputs";
import { ORG } from "../../../inputs/context";
import { ORG_STAMP, STAMP_PRIVATE_CLOUD } from "../../../inputs/organization";
import {
  runCommand,
  printWriteResult,
  sendWrite,
  withIdempotencyKey,
  withKeyOption,
  stampCloudNames,
} from "../../../helpers/common.helpers";
import type { AddStampCloudOptions } from "../../../helpers/stamps.clouds.helpers";

/**
 * takes one of a stamp's private clouds out of the clouds that serve it; the cloud itself stays. The API refuses
 * while a project in the stamp is on it, and refuses the stamp's last cloud
 */
async function removeStampCloud(
  inputs: CommandInputs,
  opts: AddStampCloudOptions,
): Promise<void> {
  const { api } = inputs;
  const {
    org: orgSlug,
    stamp: slug,
    privateCloud,
  } = await inputs.resolve(ORG, ORG_STAMP, STAMP_PRIVATE_CLOUD);
  await withIdempotencyKey(opts, async (key) => {
    const stamp = expectStatus(
      await sendWrite(key, (request) =>
        api.DELETE(
          "/v1/organizations/{orgSlug}/stamps/{stampSlug}/clusters/{clusterSlug}",
          {
            params: {
              path: {
                orgSlug,
                stampSlug: slug,
                clusterSlug: privateCloud,
              },
            },
            ...request,
          },
        ),
      ),
      200,
    );
    printWriteResult(
      stamp,
      key,
      opts,
      `${stamp.slug} now runs on ${stampCloudNames(stamp)}.`,
    );
  });
}

/** adds `remove` to `stamps clouds`, and returns it */
export function register(parent: Command): Command {
  return withKeyOption(
    parent
      .command("remove [stamp]")
      .description(
        "Remove one of a stamp's private clouds (needs an organization owner or admin); refused while a project in the stamp is on it, and for the stamp's last cloud",
      )
      .option("--org <slug>", "organization")
      .option(
        "--private-cloud <slug>",
        "the private cloud to take out of the stamp (`singlegate stamps` lists them)",
      ),
  ).action((stamp: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { stamp }, removeStampCloud),
  );
}
