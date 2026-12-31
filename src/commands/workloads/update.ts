import type { Command } from "commander";

import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { workloadTarget } from "../../inputs/targets";
import {
  runCommand,
  withStampOptions,
  apiBody,
  printWriteResult,
  sendWrite,
  withIdempotencyKey,
  withKeyOption,
  printedSchema,
  type BodyOptions,
  withBodyOptions,
} from "../../helpers/common.helpers";
import {
  BUILD_SIZE_HELP,
  parseBuildSize,
  workloadUpdatedLine,
  workloadUpdateBody,
  type WorkloadUpdateFlags,
  sizeOptions,
  sourceOptions,
  connectionOptions,
  workloadConnectionChanges,
} from "../../helpers/workloads.helpers";

type UpdateWorkloadOptions = BodyOptions & WorkloadUpdateFlags;

/** changes the workload's own settings: the flags given, laid over --file */
async function updateWorkload(
  inputs: CommandInputs,
  opts: UpdateWorkloadOptions,
): Promise<void> {
  if (await printedSchema(opts, "updateWorkload")) return;
  const { api } = inputs;
  const params = await workloadTarget(inputs);
  const body = apiBody<"updateWorkload">(
    workloadUpdateBody(
      opts,
      await workloadConnectionChanges(api, params, opts),
    ),
  );
  await withIdempotencyKey(opts, async (key) => {
    const workload = expectStatus(
      await sendWrite(key, (request) =>
        api.PATCH(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}",
          { params: { path: params }, body, ...request },
        ),
      ),
      200,
    );
    printWriteResult(workload, key, opts, workloadUpdatedLine(workload, body));
  });
}

/** adds `update` to `workloads`, and returns it */
export function register(parent: Command): Command {
  return withKeyOption(
    withBodyOptions(
      withStampOptions(
        connectionOptions(
          sourceOptions(
            sizeOptions(
              parent
                .command("update [workload]")
                .description(
                  "Change the workload's settings: name, health check, build, pre-deploy, size, machines, connections, branch, auto deploy, triggers",
                )
                .option(
                  "--name <name>",
                  "its new name, unique in its stamp; changes nothing that runs",
                )
                .option(
                  "--health-check-path <path>",
                  "HTTP path of its health check",
                )
                .option("--build-size <size>", BUILD_SIZE_HELP, parseBuildSize)
                .option(
                  "--root-directory <dir>",
                  "directory in the repository to build, from its next build",
                )
                .option(
                  "--dockerfile-path <path>",
                  "its Dockerfile, relative to the root directory, from its next build",
                )
                .option(
                  "--pre-deploy-command <command>",
                  "shell command run in the new image before each deployment",
                )
                .option(
                  "--no-pre-deploy-command",
                  "run nothing before a deployment",
                ),
            ),
          ),
        ),
      ),
    ),
  )
    .addHelpText(
      "after",
      "\nA size applies to its replicas at once and a new machine tier moves them within moments, with no new\n" +
        "release. New connections restart its replicas; --connect replaces the whole list and is refused with\n" +
        "--connections all or none. Build settings apply from its next build, and the branch, auto deploy and\n" +
        "triggers from the next push or tag. No other stamp's workload changes. For example:\n" +
        "  singlegate workloads update web --connect database:orders --connect kv:sessions",
    )
    .action((workload: string | undefined, _opts, cmd: Command) =>
      runCommand(cmd, { workload }, updateWorkload),
    );
}
