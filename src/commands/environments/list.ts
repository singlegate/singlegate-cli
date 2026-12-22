import type { Command } from "commander";
import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { orgTarget } from "../../inputs/targets";
import { printList } from "../../output/print";
import { runCommand, type CommandOptions } from "../../helpers/common.helpers";
import { whoDeploys } from "../../helpers/environments.helpers";

/** the options every environments command takes */
type OrgOptions = CommandOptions;

/** the organization's environments, with their protection, who deploys and suggested branch */
async function listEnvironments(
  inputs: CommandInputs,
  opts: OrgOptions,
): Promise<void> {
  const { api } = inputs;
  const orgSlug = await orgTarget(inputs);
  const environments = expectStatus(
    await api.GET("/v1/organizations/{orgSlug}/environments", {
      params: { path: { orgSlug } },
    }),
    200,
  );
  printList(
    environments,
    Boolean(opts.json),
    (environment) => ({
      slug: environment.slug,
      protected: environment.protected ? "yes" : "no",
      deployAccess: whoDeploys(environment),
      branch: environment.suggestedBranch,
    }),
    [
      ["slug", "environment"],
      ["protected", "protected"],
      ["deployAccess", "who deploys"],
      ["branch", "suggested branch"],
    ],
  );
}

/** adds `list` to `environments`, and returns it */
export function register(parent: Command): Command {
  return parent
    .command("list", { isDefault: true })
    .description(
      "List the organization's environments: in a protected one nothing deploys automatically",
    )
    .option("--org <slug>", "organization")
    .action((_opts, cmd: Command) => runCommand(cmd, {}, listEnvironments));
}
