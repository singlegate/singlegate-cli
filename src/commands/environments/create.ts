import type { Command } from "commander";

import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { ORG } from "../../inputs/context";
import { defineInput } from "../../inputs/input";
import {
  apiBody,
  runCommand,
  printWriteResult,
  sendWrite,
  withIdempotencyKey,
} from "../../helpers/common.helpers";
import {
  type EnvironmentWriteOptions,
  withEnvironmentFields,
  describeDeploys,
} from "../../helpers/environments.helpers";

/** a new environment's slug */
const ENVIRONMENT_SLUG = defineInput({
  name: "slug",
  noun: "environment slug",
  question: "What should the environment's slug be (e.g. staging)?",
  needs: [],
});

/**
 * adds an environment to the organization. --protected / --no-protected and --deploy-access say how it deploys;
 * what is left out comes from the platform's defaults for a new environment, never from the CLI
 */
async function createEnvironment(
  inputs: CommandInputs,
  opts: EnvironmentWriteOptions,
): Promise<void> {
  const { api } = inputs;
  const { org: orgSlug, slug } = await inputs.resolve(ORG, ENVIRONMENT_SLUG);
  let chosen = { protected: opts.protected, deployAccess: opts.deployAccess };
  if (chosen.protected === undefined || chosen.deployAccess === undefined) {
    const defaults = expectStatus(
      await api.GET("/v1/organization-defaults"),
      200,
    );
    chosen = {
      protected: chosen.protected ?? defaults.environment.protected,
      deployAccess: chosen.deployAccess ?? defaults.environment.deployAccess,
    };
  }
  const body = apiBody<"createEnvironment">({
    slug,
    ...chosen,
    suggestedBranch:
      typeof opts.suggestedBranch === "string" ? opts.suggestedBranch : null,
  });
  await withIdempotencyKey(opts, async (key) => {
    const environment = expectStatus(
      await sendWrite(key, (request) =>
        api.POST("/v1/organizations/{orgSlug}/environments", {
          params: { path: { orgSlug } },
          body,
          ...request,
        }),
      ),
      201,
    );
    printWriteResult(
      environment,
      key,
      opts,
      `Created ${environment.slug}, ${describeDeploys(environment)}. Place workloads in it through its stamps (\`singlegate stamps\`).`,
    );
  });
}

/** adds `create` to `environments`, and returns it */
export function register(parent: Command): Command {
  return withEnvironmentFields(
    parent
      .command("create [slug]")
      .description(
        "Add an environment (needs an organization owner or admin); its slug never changes",
      ),
    true,
  ).action((slug: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { slug }, createEnvironment),
  );
}
