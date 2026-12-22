import type { Command } from "commander";

import { TEAM_ROLES } from "../../../constants/apiValues";
import { expectStatus } from "../../../api/client";
import { listAll } from "../../../api/listAll";
import { textChoice } from "../../../inputs/choice";
import type { CommandInputs } from "../../../inputs/commandInputs";
import { ORG } from "../../../inputs/context";
import { fixedChoices } from "../../../inputs/fixedChoices";
import { defineInput } from "../../../inputs/input";
import { projectName, projectTarget } from "../../../inputs/targets";
import {
  apiBody,
  runCommand,
  withProjectOptions,
  type CommandOptions,
  printWriteResult,
  sendWrite,
  withIdempotencyKey,
  withKeyOption,
  type WriteOptions,
} from "../../../helpers/common.helpers";
import { memberUserId } from "../../../helpers/projects.contributors.helpers";

/** what `projects contributors set` takes */
type SetContributorOptions = WriteOptions & CommandOptions & { role?: string };

/** an organization member given a role in the project, by email */
const MEMBER_EMAIL = defineInput({
  name: "email",
  noun: "member",
  question: "Which member?",
  needs: [ORG],
  choices: async ({ api, values }) =>
    (
      await listAll(api, "/v1/organizations/{orgSlug}/members", {
        params: { path: { orgSlug: values.org } },
      })
    ).map((member) =>
      textChoice(
        member.user.email,
        `${member.user.name} <${member.user.email}>`,
      ),
    ),
});

/** the role a contributor gets in the project */
const CONTRIBUTOR_ROLE = defineInput({
  name: "role",
  noun: "role",
  question: "Which role?",
  needs: [],
  choices: fixedChoices(TEAM_ROLES),
});

/** gives a member a role in the project, which applies in every environment */
async function setContributor(
  inputs: CommandInputs,
  opts: SetContributorOptions,
): Promise<void> {
  const { api } = inputs;
  const project = await projectTarget(inputs);
  const { email, role } = await inputs.resolve(MEMBER_EMAIL, CONTRIBUTOR_ROLE);
  const userId = await memberUserId(api, project.orgSlug, email);
  const body = apiBody<"putProjectContributor">({
    role,
  });
  await withIdempotencyKey(opts, async (key) => {
    const contributor = expectStatus(
      await sendWrite(key, (request) =>
        api.PUT(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/contributors/{userId}",
          { params: { path: { ...project, userId } }, body, ...request },
        ),
      ),
      200,
    );
    printWriteResult(
      contributor,
      key,
      opts,
      `${email} is ${contributor.role} of ${await projectName(inputs)}.`,
    );
  });
}

/** adds `set` to `projects contributors`, and returns it */
export function register(parent: Command): Command {
  return withKeyOption(
    withProjectOptions(
      parent
        .command("set [email]")
        .description(
          "Give an organization member a role in the project, in every environment (needs a project admin)",
        )
        .option("--role <role>", TEAM_ROLES.join(", ")),
    ),
  ).action((email: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { email }, setContributor),
  );
}
