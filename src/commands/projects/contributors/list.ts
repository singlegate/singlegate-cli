import type { Command } from "commander";
import { listAll } from "../../../api/listAll";
import type { CommandInputs } from "../../../inputs/commandInputs";
import { projectTarget } from "../../../inputs/targets";
import { printList } from "../../../output/print";
import {
  runCommand,
  withProjectOptions,
  type CommandOptions,
} from "../../../helpers/common.helpers";

/** the project's contributors: one row per member, whose role applies to the whole project */
async function listContributors(
  inputs: CommandInputs,
  opts: CommandOptions,
): Promise<void> {
  const { api } = inputs;
  const params = await projectTarget(inputs);
  const contributors = await listAll(
    api,
    "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/contributors",
    { params: { path: params } },
  );
  printList(
    contributors,
    Boolean(opts.json),
    (contributor) => ({
      email: contributor.user.email,
      name: contributor.user.name,
      role: contributor.role,
    }),
    [
      ["email", "email"],
      ["name", "name"],
      ["role", "role"],
    ],
  );
}

/** adds `list` to `projects contributors`, and returns it */
export function register(parent: Command): Command {
  return withProjectOptions(
    parent
      .command("list", { isDefault: true })
      .description("List the project's contributors"),
  ).action((_opts, cmd: Command) => runCommand(cmd, {}, listContributors));
}
