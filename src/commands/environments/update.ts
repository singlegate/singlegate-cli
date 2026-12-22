import type { Command } from "commander";

import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { ORG } from "../../inputs/context";
import { ORG_ENVIRONMENT } from "../../inputs/organization";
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

/**
 * changes an environment: the flags given, nothing else. --protected also turns automatic deploy off on every
 * workload in it; --no-protected turns none back on
 */
async function updateEnvironment(
  inputs: CommandInputs,
  opts: EnvironmentWriteOptions,
): Promise<void> {
  const { api } = inputs;
  const { org: orgSlug, environment: slug } = await inputs.resolve(
    ORG,
    ORG_ENVIRONMENT,
  );
  const body = apiBody<"updateEnvironment">({
    protected: opts.protected,
    deployAccess: opts.deployAccess,
    suggestedBranch:
      opts.suggestedBranch === false ? null : opts.suggestedBranch,
  });
  await withIdempotencyKey(opts, async (key) => {
    const environment = expectStatus(
      await sendWrite(key, (request) =>
        api.PATCH(
          "/v1/organizations/{orgSlug}/environments/{environmentSlug}",
          {
            params: { path: { orgSlug, environmentSlug: slug } },
            body,
            ...request,
          },
        ),
      ),
      200,
    );
    printWriteResult(
      environment,
      key,
      opts,
      `Updated ${environment.slug}, ${describeDeploys(environment)}.`,
    );
  });
}

/** adds `update` to `environments`, and returns it */
export function register(parent: Command): Command {
  return withEnvironmentFields(
    parent
      .command("update [environment]")
      .description(
        "Change an environment's protection, who may deploy in it, or its suggested branch",
      ),
    false,
  ).action((environment: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { environment }, updateEnvironment),
  );
}
