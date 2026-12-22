import type { Command } from "commander";
import { expectStatus } from "../../../api/client";
import { info, printJson } from "../../../output/print";
import type { CommandInputs } from "../../../inputs/commandInputs";
import { ORG, PROJECT, PROJECT_STAMP, WORKLOAD } from "../../../inputs/context";
import { defineInput, type Choice } from "../../../inputs/input";
import { workloadName, workloadTarget } from "../../../inputs/targets";
import {
  runCommand,
  withWorkloadOptions,
  type CommandOptions,
} from "../../../helpers/common.helpers";
import { workloadIdentities } from "../../../helpers/workloads.identity.helpers";

/** one of the workload's identities, by name, looked up for its id */
const IDENTITY = defineInput({
  name: "identity",
  flag: "name",
  noun: "identity",
  question: "Which identity?",
  needs: [ORG, PROJECT, PROJECT_STAMP, WORKLOAD],
  lookUp: true,
  choices: async ({
    api,
    values,
  }): Promise<Choice<{ id: string; name: string }>[]> =>
    (await workloadIdentities(api, values)).map((identity) => ({
      value: identity.name,
      label: `${identity.name} (${identity.provider})`,
      data: { id: identity.id, name: identity.name },
    })),
  notFound: (named, values) =>
    `${values.workload.name} has no identity named ${named}.`,
  none: (values) => `${values.workload.name} has no identity.`,
});

async function remove(
  inputs: CommandInputs,
  opts: CommandOptions,
): Promise<void> {
  const { api } = inputs;
  const params = await workloadTarget(inputs);
  const { identity } = await inputs.resolve(IDENTITY);
  const { name } = identity;
  if (
    !(await inputs.confirm(
      `Remove the ${name} identity from ${await workloadName(inputs)}? Its token is removed from the workload on the next deploy.`,
    ))
  ) {
    info("Not removed.");
    return;
  }
  expectStatus(
    await api.DELETE(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/identities/{workloadIdentityId}",
      { params: { path: { ...params, workloadIdentityId: identity.id } } },
    ),
    204,
  );
  if (opts.json) {
    printJson({ id: identity.id, name: identity.name });
    return;
  }
  info(
    `Removed the ${name} identity. Its token is removed from the workload on the next deploy.`,
  );
}

/** adds `remove` to `workloads identity`, and returns it */
export function register(parent: Command): Command {
  return withWorkloadOptions(
    parent
      .command("remove [name]")
      .description("Remove an identity (on the next deploy)")
      .option("--yes", "remove without asking"),
  ).action((name: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { name }, remove),
  );
}
