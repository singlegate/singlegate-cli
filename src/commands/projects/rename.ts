import type { Command } from "commander";
import { expectStatus } from "../../api/client";
import { info, printJson } from "../../output/print";
import type { CommandInputs } from "../../inputs/commandInputs";
import { defineInput } from "../../inputs/input";
import { projectName, projectTarget } from "../../inputs/targets";
import {
  runCommand,
  withProjectNameOptions,
  type CommandOptions,
} from "../../helpers/common.helpers";

/** the project's new name */
const NEW_PROJECT_NAME = defineInput({
  name: "name",
  noun: "project name",
  question: "What should the project be called now?",
  needs: [],
});

/**
 * renames the project (--project, or the linked directory's). Only people read its name: its slug, stamps and what
 * runs there stay as they are
 */
async function renameProject(
  inputs: CommandInputs,
  opts: CommandOptions,
): Promise<void> {
  const { api } = inputs;
  const params = await projectTarget(inputs);
  const previous = await projectName(inputs);
  const { name } = await inputs.resolve(NEW_PROJECT_NAME);
  const project = expectStatus(
    await api.PATCH(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}",
      { params: { path: params }, body: { name } },
    ),
    200,
  );
  if (opts.json) {
    printJson(project);
    return;
  }
  info(
    `Renamed ${previous}: it is now named ${project.name}. Commands take the new name.`,
  );
}

/** adds `rename` to `projects`, and returns it */
export function register(parent: Command): Command {
  const command = parent
    .command("rename [name]")
    .description(
      "Rename the project (--project, or the linked directory's); its slug, stamps and what runs there stay as they are",
    )
    .option("--org <slug>", "organization");
  return withProjectNameOptions(command).action(
    (name: string | undefined, _opts, cmd: Command) =>
      runCommand(cmd, { name }, renameProject),
  );
}
