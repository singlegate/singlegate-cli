import type { Command } from "commander";

import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { orgTarget } from "../../inputs/targets";
import {
  apiBody,
  runCommand,
  printWriteResult,
  sendWrite,
  withIdempotencyKey,
  withKeyOption,
  type WriteOptions,
} from "../../helpers/common.helpers";

/** what `orgs update` takes; at least one setting */
type UpdateOrganizationOptions = WriteOptions & {
  name?: string;
  /** --platform-stamps (true) or --no-platform-stamps (false); undefined when neither is given */
  platformStamps?: boolean;
};

/** renames the organization, or turns Singlegate's stamps on or off for its teams */
async function updateOrganization(
  inputs: CommandInputs,
  opts: UpdateOrganizationOptions,
): Promise<void> {
  const { api } = inputs;
  const orgSlug = await orgTarget(inputs);
  const body = apiBody<"updateOrganization">({
    ...(opts.name === undefined ? {} : { name: opts.name }),
    ...(opts.platformStamps === undefined
      ? {}
      : { platformStampsEnabled: opts.platformStamps }),
  });
  await withIdempotencyKey(opts, async (key) => {
    const organization = expectStatus(
      await sendWrite(key, (request) =>
        api.PATCH("/v1/organizations/{orgSlug}", {
          params: { path: { orgSlug } },
          body,
          ...request,
        }),
      ),
      200,
    );
    printWriteResult(
      organization,
      key,
      opts,
      `Updated ${organization.name} (${organization.slug}): Singlegate's stamps ${organization.platformStampsEnabled ? "on" : "off"}.`,
    );
  });
}

/** adds `update` to `orgs`, and returns it */
export function register(parent: Command): Command {
  return withKeyOption(
    parent
      .command("update")
      .description(
        "Rename the organization, or turn Singlegate's stamps on or off for its teams (needs an organization owner or admin)",
      )
      .option("--org <slug>", "organization")
      .option("--name <name>", "its new name")
      .option(
        "--platform-stamps",
        "let every team of the organization use Singlegate's stamps",
      )
      .option(
        "--no-platform-stamps",
        "turn Singlegate's stamps off for all its teams; refused while anything of the organization runs in one",
      ),
  ).action((_opts, cmd: Command) => runCommand(cmd, {}, updateOrganization));
}
