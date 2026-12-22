import type { Command } from "commander";
import { expectStatus } from "../../../api/client";
import { listAll } from "../../../api/listAll";
import { textChoice } from "../../../inputs/choice";
import type { CommandInputs } from "../../../inputs/commandInputs";
import { ORG, PROJECT } from "../../../inputs/context";
import { defineInput } from "../../../inputs/input";
import { projectParams } from "../../../inputs/projectParams";
import { projectName, projectTarget } from "../../../inputs/targets";
import { info } from "../../../output/print";
import {
  runCommand,
  withProjectOptions,
} from "../../../helpers/common.helpers";
import { memberUserId } from "../../../helpers/projects.contributors.helpers";

/** one of the project's contributors, by email */
const CONTRIBUTOR_EMAIL = defineInput({
  name: "email",
  noun: "contributor",
  question: "Which contributor?",
  needs: [ORG, PROJECT],
  choices: async ({ api, values }) =>
    (
      await listAll(
        api,
        "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/contributors",
        { params: { path: projectParams(values) } },
      )
    ).map((contributor) =>
      textChoice(
        contributor.user.email,
        `${contributor.user.name} <${contributor.user.email}> (${contributor.role})`,
      ),
    ),
  none: (values) => `Project ${values.project.name} has no contributor.`,
});

/** removes a member from the project's contributors */
async function removeContributor(inputs: CommandInputs): Promise<void> {
  const { api } = inputs;
  const project = await projectTarget(inputs);
  const { email } = await inputs.resolve(CONTRIBUTOR_EMAIL);
  const userId = await memberUserId(api, project.orgSlug, email);
  expectStatus(
    await api.DELETE(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/contributors/{userId}",
      { params: { path: { ...project, userId } } },
    ),
    204,
  );
  info(`Removed ${email} from ${await projectName(inputs)}.`);
}

/** adds `remove` to `projects contributors`, and returns it */
export function register(parent: Command): Command {
  return withProjectOptions(
    parent
      .command("remove [email]")
      .description("Remove a member's role in the project"),
  ).action((email: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { email }, removeContributor),
  );
}
