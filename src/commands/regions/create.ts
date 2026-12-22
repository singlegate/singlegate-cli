import type { Command } from "commander";

import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { ORG } from "../../inputs/context";
import { defineInput } from "../../inputs/input";
import { CLOUD_PROVIDER, LOCATION } from "../../inputs/organization";
import {
  apiBody,
  runCommand,
  printWriteResult,
  sendWrite,
  withIdempotencyKey,
  withKeyOption,
  type WriteOptions,
} from "../../helpers/common.helpers";

/** a new region's slug */
const REGION_SLUG = defineInput({
  name: "slug",
  noun: "region slug",
  question: "What should the region's slug be (e.g. us-east-2)?",
  needs: [],
});

/** what `regions create` takes */
type CreateRegionOptions = WriteOptions & {
  cloud?: string;
  location?: string;
};

/** adds a region, tied to one cloud location; its slug, cloud provider and location never change */
async function createRegion(
  inputs: CommandInputs,
  opts: CreateRegionOptions,
): Promise<void> {
  const { api } = inputs;
  const {
    org: orgSlug,
    slug,
    cloud,
    location,
  } = await inputs.resolve(ORG, REGION_SLUG, CLOUD_PROVIDER, LOCATION);
  const body = apiBody<"createRegion">({
    slug,
    cloudProvider: cloud,
    location,
  });
  await withIdempotencyKey(opts, async (key) => {
    const region = expectStatus(
      await sendWrite(key, (request) =>
        api.POST("/v1/organizations/{orgSlug}/regions", {
          params: { path: { orgSlug } },
          body,
          ...request,
        }),
      ),
      201,
    );
    printWriteResult(
      region,
      key,
      opts,
      `Created region ${region.slug} in ${region.location}. Run an environment there with \`singlegate stamps create\`.`,
    );
  });
}

/** adds `create` to `regions`, and returns it */
export function register(parent: Command): Command {
  return withKeyOption(
    parent
      .command("create [slug]")
      .description(
        "Add a region (needs an organization owner or admin); its slug, cloud provider and location never change",
      )
      .option("--org <slug>", "organization")
      .option("--cloud <provider>", "the cloud provider, e.g. aws")
      .option(
        "--location <code>",
        "the Singlegate region it runs in, by its code, e.g. us-east",
      ),
  ).action((slug: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { slug }, createRegion),
  );
}
