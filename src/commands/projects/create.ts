import type { Command } from "commander";
import { expectStatus } from "../../api/client";
import { info, printJson } from "../../output/print";
import type { CommandInputs } from "../../inputs/commandInputs";
import { ORG, TEAM } from "../../inputs/context";
import { defineInput } from "../../inputs/input";
import { runCommand, type CommandOptions } from "../../helpers/common.helpers";

/** a new project's name */
const PROJECT_NAME = defineInput({
  name: "name",
  noun: "project name",
  question: "What should the project be called?",
  needs: [],
});

/** what `projects create` takes besides the organization */
type CreateProjectOptions = CommandOptions & {
  team?: string;
};

/**
 * creates a project. It owns no repository: each workload names the one it is built from. It uses the organization's
 * environments, and has a stamp once a workload or another resource is created there
 */
async function createProject(
  inputs: CommandInputs,
  opts: CreateProjectOptions,
): Promise<void> {
  const { api } = inputs;
  const {
    org: orgSlug,
    team,
    name,
  } = await inputs.resolve(ORG, TEAM, PROJECT_NAME);
  const project = expectStatus(
    await api.POST("/v1/organizations/{orgSlug}/teams/{teamSlug}/projects", {
      params: { path: { orgSlug, teamSlug: team } },
      body: { name },
    }),
    201,
  );
  if (opts.json) {
    printJson(project);
    return;
  }
  info(`Created ${project.name} (${orgSlug}/${project.slug}).`);
  info(
    "It has nothing in it yet: `singlegate workloads create --stamp <slug> --repo <id> --git-installation <id>` creates its first workload.",
  );
}

/** adds `create` to `projects`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("create [name]")
    .description(
      "Create a project; it uses the organization's environments (`singlegate environments`), and each workload in it names its own repository",
    )
    .option("--org <slug>", "organization")
    .option("--team <slug>", "the team that owns it")
    .action((name: string | undefined, _opts, cmd: Command) =>
      runCommand(cmd, { name }, createProject),
    );
}
