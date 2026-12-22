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
      slug: project.slug,
      name: project.name,
      team: project.team.slug,
    }),
    [
      ["slug", "slug"],
      ["name", "name"],
      ["team", "team"],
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
