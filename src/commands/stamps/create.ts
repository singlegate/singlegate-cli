import type { Command } from "commander";

import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { ORG } from "../../inputs/context";
import {
  ORG_ENVIRONMENT,
  PRIVATE_CLOUD,
  REGION,
} from "../../inputs/organization";
import {
  apiBody,
  runCommand,
  printWriteResult,
  sendWrite,
  withIdempotencyKey,
  withKeyOption,
  type WriteOptions,
  stampCloudNames,
} from "../../helpers/common.helpers";

/** what `stamps create` takes */
type CreateStampOptions = WriteOptions & {
  region?: string;
  privateCloud?: string;
};

/**
 * runs an environment in a region on one of the organization's private clouds; its slug is
 * <environment>.<region>. No team may use it until `stamps teams` grants it
 */
async function createStamp(
  inputs: CommandInputs,
  opts: CreateStampOptions,
): Promise<void> {
  const { api } = inputs;
  const {
    org: orgSlug,
    environment,
    region,
    privateCloud: cloud,
  } = await inputs.resolve(ORG, ORG_ENVIRONMENT, REGION, PRIVATE_CLOUD);
  const body = apiBody<"createStamp">({
    environment,
    region,
    clusterId: cloud.id,
  });
  await withIdempotencyKey(opts, async (key) => {
    const stamp = expectStatus(
      await sendWrite(key, (request) =>
        api.POST("/v1/organizations/{orgSlug}/stamps", {
          params: { path: { orgSlug } },
          body,
          ...request,
        }),
      ),
      201,
    );
    printWriteResult(
      stamp,
      key,
      opts,
      `Created stamp ${stamp.slug} on ${stampCloudNames(stamp)}. Grant teams with \`singlegate stamps teams ${stamp.slug} --team <slug>\`.`,
    );
  });
}

/** adds `create` to `stamps`, and returns it */
export function register(parent: Command): Command {
  return withKeyOption(
    parent
      .command("create")
      .description(
        "Run an environment in a region on one of your private clouds (needs an organization owner or admin)",
      )
      .option("--org <slug>", "organization")
      .option("--environment <slug>", "the environment")
      .option("--region <slug>", "the region")
      .option(
        "--private-cloud <slug>",
        "the private cloud in the region's location that serves it (`singlegate clouds` lists them)",
      ),
  ).action((_opts, cmd: Command) => runCommand(cmd, {}, createStamp));
}
