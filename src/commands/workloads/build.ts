import type { Command } from "commander";
import { shellQuote } from "../../inputs/shellQuote";
import { expectStatus } from "../../api/client";
import { CliError, EXIT } from "../../errors";
import { info } from "../../output/print";
import type { CommandInputs } from "../../inputs/commandInputs";
import { workloadName, workloadTarget } from "../../inputs/targets";
import {
  runCommand,
  withStampOptions,
  sendWrite,
  withIdempotencyKey,
  withKeyOption,
  type WriteOptions,
  report,
} from "../../helpers/common.helpers";
import { listWorkloadBuilds, follow } from "../../helpers/workloads.helpers";

interface BuildOptions extends WriteOptions {
  branch?: string;
  follow?: boolean;
}

/** builds the head of the workload's branch, or --branch, with the variables its builds receive */
async function build(inputs: CommandInputs, opts: BuildOptions): Promise<void> {
  const { api } = inputs;
  const params = await workloadTarget(inputs);
  const name = await workloadName(inputs);
  // a followed build stays open, so the command that needs no question is printed now
  inputs.printCommand();

  await withIdempotencyKey(opts, async (key) => {
    let created = expectStatus(
      await sendWrite(key, (request) =>
        api.POST(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/builds",
          {
            params: { path: params },
            body: opts.branch ? { branch: opts.branch } : {},
            ...request,
          },
        ),
      ),
      201,
    );
    if (opts.follow) {
      info(`Building #${created.buildNumber} of ${created.ref}…`);
      await follow(
        (after, signal) =>
          api.GET(
            "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/builds/{buildId}/log",
            {
              params: {
                path: { ...params, buildId: created.id },
                query: { after, wait: true },
              },
              signal,
            },
          ),
        opts,
        `singlegate workloads builds ${shellQuote(name)}`,
      );
      const finished = (await listWorkloadBuilds(api, params)).find(
        (candidate) => candidate.id === created.id,
      );
      if (!finished) {
        throw new CliError(
          `Build #${created.buildNumber} finished, but its status could not be read.`,
          EXIT.failure,
        );
      }
      created = finished;
    }
    report(
      created,
      key,
      opts,
      `Build #${created.buildNumber} of ${created.ref} is ${created.status}.`,
    );
  });
}

/** adds `build` to `workloads`, and returns it */
export function register(parent: Command): Command {
  return withKeyOption(
    withStampOptions(
      parent
        .command("build [workload]")
        .description("Build the head of the workload's branch, or --branch")
        .option("--branch <name>", "the branch to build")
        .option("--follow", "stream the build's log until it finishes")
        .addHelpText(
          "after",
          "\nIn a protected environment, or with auto deploy off, the build is made and not released:\n" +
            "`singlegate workloads deploy` releases it. The build sees the variables available to builds at every level\n" +
            "(`singlegate env list --workload <name>`).",
        ),
    ),
  ).action((workload: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { workload }, build),
  );
}
