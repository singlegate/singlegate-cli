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

/** what `orgs create` takes */
type CreateOrganizationOptions = WriteOptions & {
  team?: string;
  preset?: string;
};

/** a new organization's name */
const ORGANIZATION_NAME = defineInput({
  name: "name",
  noun: "organization name",
  question: "What should the organization be called?",
  needs: [],
});

/**
 * creates an organization owned by the caller with its first team, named by --team, and the environments of
 * --preset; what is left out comes from the platform's defaults for a new organization
 */
async function createOrganization(
  inputs: CommandInputs,
  opts: CreateOrganizationOptions,
): Promise<void> {
  const { api } = inputs;
  const { name } = await inputs.resolve(ORGANIZATION_NAME);
  const defaults = expectStatus(
    await api.GET("/v1/organization-defaults"),
    200,
  );
  const body = apiBody<"createOrganization">(
    newOrganizationBody(name, defaults, opts),
  );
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
      `Created ${organization.name} (${organization.slug}), with team ${body.firstTeamName} and environments ${body.environments.map((environment) => environment.slug).join(", ")}. Make it the default with \`singlegate orgs switch ${organization.slug}\`.`,
    );
  });
}

/** adds `create` to `orgs`, and returns it */
export function register(parent: Command): Command {
  return withKeyOption(
    parent
      .command("create [name]")
      .description(
        "Create an organization you own with its first team, with the platform's default team name and environments unless given",
      )
      .option(
        "--team <name>",
        "the first team's name (default: the platform's)",
      )
      .option(
        "--preset <id>",
        "the environments to start with (default: the platform's default preset)",
      ),
  ).action((name: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { name }, createOrganization),
  );
}
