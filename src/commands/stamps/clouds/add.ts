import type { Command } from "commander";

import { expectStatus } from "../../../api/client";
import type { CommandInputs } from "../../../inputs/commandInputs";
import { ORG } from "../../../inputs/context";
import { ORG_STAMP, PRIVATE_CLOUD } from "../../../inputs/organization";
import {
  apiBody,
  runCommand,
  printWriteResult,
  sendWrite,
  withIdempotencyKey,
  withKeyOption,
  stampCloudNames,
} from "../../../helpers/common.helpers";
import type { AddStampCloudOptions } from "../../../helpers/stamps.clouds.helpers";

/**
 * adds one of the organization's private clouds to a stamp, for more room: new projects go to the fullest cloud that
 * still has room, and a project already in the stamp stays where it is
 */
async function addStampCloud(
  inputs: CommandInputs,
  opts: AddStampCloudOptions,
): Promise<void> {
  const { api } = inputs;
  const {
    org: orgSlug,
    stamp: slug,
    privateCloud: cloud,
  } = await inputs.resolve(ORG, ORG_STAMP, PRIVATE_CLOUD);
  const body = apiBody<"attachStampCluster">({
    clusterId: cloud.id,
  });
  await withIdempotencyKey(opts, async (key) => {
    const stamp = expectStatus(
      await sendWrite(key, (request) =>
        api.POST("/v1/organizations/{orgSlug}/stamps/{stampSlug}/clusters", {
          params: { path: { orgSlug, stampSlug: slug } },
          body,
          ...request,
        }),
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

/** adds `add` to `stamps clouds`, and returns it */
export function register(parent: Command): Command {
  return withKeyOption(
    parent
      .command("add [stamp]")
      .description(
        "Add one of your private clouds to a stamp for more room (needs an organization owner or admin); projects already in it stay where they are",
      )
      .option("--org <slug>", "organization")
      .option(
        "--private-cloud <slug>",
        "a private cloud in the stamp's region's location (`singlegate clouds` lists them)",
      ),
  ).action((stamp: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { stamp }, addStampCloud),
  );
}
