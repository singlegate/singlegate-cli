import type { Command } from "commander";

import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { defineInput } from "../../inputs/input";
import {
  apiBody,
  runCommand,
  printWriteResult,
  sendWrite,
  withIdempotencyKey,
  withKeyOption,
  type WriteOptions,
} from "../../helpers/common.helpers";
import { newOrganizationBody } from "../../helpers/orgs.helpers";
import { ORGANIZATION_DEFAULTS } from "../../constants/organizations";

/** what `orgs create` takes */
type CreateOrganizationOptions = WriteOptions & {
  team?: string;
};

/** a new organization's name */
const ORGANIZATION_NAME = defineInput({
  name: "name",
  noun: "organization name",
  question: "What should the organization be called?",
  needs: [],
});

/**
 * creates an organization owned by the caller with its first team, named by --team or Main; the API makes the
 * environments every organization starts with
 */
async function createOrganization(
  inputs: CommandInputs,
  opts: CreateOrganizationOptions,
): Promise<void> {
  const { api } = inputs;
  const { name } = await inputs.resolve(ORGANIZATION_NAME);
  const body = apiBody<"createOrganization">(newOrganizationBody(name, opts));
  await withIdempotencyKey(opts, async (key) => {
    const organization = expectStatus(
      await sendWrite(key, (request) =>
        api.POST("/v1/organizations", { body, ...request }),
      ),
      201,
    );
    printWriteResult(
      organization,
      key,
      opts,
      `Created ${organization.name} (${organization.slug}), with team ${body.firstTeamName}; \`singlegate environments\` lists its environments. Make it the default with \`singlegate orgs switch ${organization.slug}\`.`,
    );
  });
}

/** adds `create` to `orgs`, and returns it */
export function register(parent: Command): Command {
  return withKeyOption(
    parent
      .command("create [name]")
      .description(
        "Create an organization you own with its first team and the environments every organization starts with",
      )
      .option(
        "--team <name>",
        `the first team's name (default: ${ORGANIZATION_DEFAULTS.firstTeamName})`,
      ),
  ).action((name: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { name }, createOrganization),
  );
}
