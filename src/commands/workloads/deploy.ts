import type { Command } from "commander";
import { shellQuote } from "../../inputs/shellQuote";
import { expectStatus } from "../../api/client";
import { info } from "../../output/print";
import type { CommandInputs } from "../../inputs/commandInputs";
import { workloadName, workloadTarget } from "../../inputs/targets";
import {
  parsePositiveInt,
  runCommand,
  withStampOptions,
  sendWrite,
  withIdempotencyKey,
  withKeyOption,
  type WriteOptions,
  report,
} from "../../helpers/common.helpers";
import {
  deployBody,
  pickBuild,
  buildText,
  listWorkloadBuilds,
  follow,
} from "../../helpers/workloads.helpers";

interface DeployOptions extends WriteOptions {
  build?: string;
  skipCanary?: boolean;
  follow?: boolean;
}

/** releases a succeeded build into the workload: the newest of its branch by default, or --build <number> */
async function deploy(
  inputs: CommandInputs,
  opts: DeployOptions,
): Promise<void> {
  const { api } = inputs;
  const params = await workloadTarget(inputs);
  const name = await workloadName(inputs);
  // a followed deployment stays open, so the command that needs no question is printed now
  inputs.printCommand();
  const workload = expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}",
      { params: { path: params } },
    ),
    200,
  );
  const build = pickBuild(await listWorkloadBuilds(api, params), {
    buildNumber:
      opts.build === undefined
        ? undefined
        : parsePositiveInt(opts.build, "--build"),
    branch: workload.branch,
  });
  const body = deployBody(build, Boolean(opts.skipCanary));

  await withIdempotencyKey(opts, async (key) => {
    let deployment = expectStatus(
      await sendWrite(key, (request) =>
        api.POST(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/deployments",
          { params: { path: params }, body, ...request },
        ),
      ),
      201,
    );
    if (opts.follow) {
      info(`Deploying ${buildText(build)} (deployment ${deployment.id})…`);
      const deploymentParams = {
        ...params,
        workloadDeploymentId: deployment.id,
      };
      await follow(
        (after, signal) =>
          api.GET(
            "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/deployments/{workloadDeploymentId}/log",
            {
              params: { path: deploymentParams, query: { after, wait: true } },
              signal,
            },
          ),
        opts,
        `singlegate workloads deployments ${shellQuote(name)}`,
      );
      deployment = expectStatus(
        await api.GET(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/deployments/{workloadDeploymentId}",
          { params: { path: deploymentParams } },
        ),
        200,
      );
    }
    report(
      deployment,
      key,
      opts,
      `Deployment ${deployment.id} of ${buildText(build)} is ${deployment.serving ?? deployment.status}.`,
    );
  });
}

/** adds `deploy` to `workloads`, and returns it */
export function register(parent: Command): Command {
  return withKeyOption(
    withStampOptions(
      parent
        .command("deploy [workload]")
        .description(
          "Release a succeeded build: the newest of the workload's branch, or --build <number>",
        )
        .option(
          "--build <number>",
          "the build to release: of the workload's branch or a tag",
        )
        .option(
          "--skip-canary",
          "release to all traffic at once instead of following the workload's canary policy",
        )
        .option("--follow", "stream the deployment's log until it finishes")
        .addHelpText(
          "after",
          "\nIn a protected environment nothing deploys automatically: this command releases each build there,\n" +
            "for those the environment lets deploy (`singlegate environments`).",
        ),
    ),
  ).action((workload: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { workload }, deploy),
  );
}
