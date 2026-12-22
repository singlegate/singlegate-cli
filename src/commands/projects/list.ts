import type { Command } from "commander";
import { listAll } from "../../api/listAll";
import { printList } from "../../output/print";
import type { CommandInputs } from "../../inputs/commandInputs";
import { orgTarget } from "../../inputs/targets";
import { runCommand, type CommandOptions } from "../../helpers/common.helpers";

async function listProjects(
  inputs: CommandInputs,
  opts: CommandOptions,
): Promise<void> {
  const { api } = inputs;
  const orgSlug = await orgTarget(inputs);
  const projects = await listAll(api, "/v1/organizations/{orgSlug}/projects", {
    params: { path: { orgSlug } },
  });
  printList(
    projects,
    Boolean(opts.json),
    (project) => ({
      name: project.name,
      slug: project.slug,
      team: project.team.name,
      teamSlug: project.team.slug,
    }),
    [
      ["name", "name"],
      ["slug", "slug"],
      ["team", "team"],
      ["teamSlug", "team slug"],
    ],
  );
}

/** adds `list` to `projects`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("list", { isDefault: true })
    .description("List the organization's projects")
    .option("--org <slug>", "organization")
    .action((_opts, cmd: Command) => runCommand(cmd, {}, listProjects));
}
