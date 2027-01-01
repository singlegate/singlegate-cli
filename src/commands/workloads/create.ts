import type { Command } from "commander";

import { BUILD_SIZES, WORKLOAD_TYPES } from "../../constants/apiValues";
import { expectStatus } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import { fixedChoices } from "../../inputs/fixedChoices";
import { defineInput } from "../../inputs/input";
import { GIT_INSTALLATION, REPOSITORY } from "../../inputs/repository";
import { newResourceStampTarget } from "../../inputs/targets";
import {
  optionalInt,
  runCommand,
  withStampOptions,
  mergeBody,
  apiBody,
  printWriteResult,
  sendWrite,
  withIdempotencyKey,
  withKeyOption,
  printedSchema,
  type BodyOptions,
  withBodyOptions,
  provideFromFile,
} from "../../helpers/common.helpers";
import {
  newWorkloadDefaults,
  parseBuildSize,
  workloadCreateBody,
  workloadTypeDefaults,
  workloadSourceChanges,
  type WorkloadSourceFlags,
  sizeOptions,
  sourceOptions,
  connectionOptions,
  workloadConnectionChanges,
  type WorkloadConnectionFlags,
} from "../../helpers/workloads.helpers";
import { stampProjectEnvironment } from "../../helpers/stamps.helpers";
import type { BuildSize } from "../../constants/apiValues";
import { DEFAULT_BUILD_SIZE } from "../../constants/workloads";

/** a new workload's name */
const WORKLOAD_NAME = defineInput({
  name: "name",
  noun: "workload name",
  question: "What should the workload be called?",
  needs: [],
});

/** a new workload's type */
const WORKLOAD_TYPE = defineInput({
  name: "type",
  noun: "workload type",
  question: "Which type of workload?",
  needs: [],
  choices: fixedChoices(WORKLOAD_TYPES),
});

/** what `workloads create` takes */
type CreateWorkloadOptions = BodyOptions &
  WorkloadSourceFlags &
  WorkloadConnectionFlags & {
    name?: string;
    type?: string;
    repo?: string;
    gitInstallation?: string;
    replicas?: string;
    cpu?: string;
    memory?: string;
    machineTier?: string;
    /** already parsed by parseBuildSize */
    buildSize?: BuildSize;
  };

/**
 * creates a workload in the stamp from its API body (--file), with the flags laid over it, and for whatever neither
 * gives what a new workload starts with in the stamp's environment (newWorkloadDefaults), which the CLI sends
 */
async function createWorkload(
  inputs: CommandInputs,
  opts: CreateWorkloadOptions,
): Promise<void> {
  if (await printedSchema(opts, "createWorkload")) return;
  const { api } = inputs;
  const params = await newResourceStampTarget(inputs);
  provideFromFile(inputs, { ...opts }, mergeBody(opts.file, {}), [
    { input: WORKLOAD_NAME, bodyField: "name" },
    { input: WORKLOAD_TYPE, bodyField: "workloadType" },
    { input: GIT_INSTALLATION, bodyField: "gitInstallationId" },
    { input: REPOSITORY, bodyField: "repoId" },
  ]);
  const { name, type, gitInstallation, repo } = await inputs.resolve(
    WORKLOAD_NAME,
    WORKLOAD_TYPE,
    GIT_INSTALLATION,
    REPOSITORY,
  );
  // the stamp's environment decides the branch and whether it deploys by itself; the rest are the CLI's constants. It
  // comes with the project's own stamp list, which a token limited to the project reaches
  const { stampSlug, ...project } = params;
  const defaults = newWorkloadDefaults(
    stampProjectEnvironment(
      expectStatus(
        await api.GET(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps",
          { params: { path: project } },
        ),
        200,
      ),
      stampSlug,
    ),
  );
  const flags = {
    name,
    workloadType: type,
    repoId: repo,
    gitInstallationId: gitInstallation,
    replicas: optionalInt(opts.replicas, "--replicas"),
    cpuRequest: optionalInt(opts.cpu, "--cpu"),
    memoryRequest: optionalInt(opts.memory, "--memory"),
    machineTier: opts.machineTier,
    buildSize: opts.buildSize,
    ...(await workloadConnectionChanges(api, params, opts)),
    ...workloadSourceChanges(opts),
  };
  const typeDefaults = workloadTypeDefaults(
    defaults,
    mergeBody(opts.file, flags).workloadType,
  );
  const body = apiBody<"createWorkload">(
    workloadCreateBody(defaults, opts.file, flags, typeDefaults),
  );
  await withIdempotencyKey(opts, async (key) => {
    const workload = expectStatus(
      await sendWrite(key, (request) =>
        api.POST(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads",
          { params: { path: params }, body, ...request },
        ),
      ),
      201,
    );
    const next = workload.autoDeploy
      ? `it builds the head of ${workload.branch} next and deploys the first build that succeeds`
      : "nothing deploys by itself: `singlegate workloads build` and `singlegate workloads deploy` release it";
    printWriteResult(
      workload,
      key,
      opts,
      `Created ${workload.name} (${workload.slug}) in ${workload.stamp.slug}; ${next}.`,
    );
  });
}

/** adds `create` to `workloads`, and returns it */
export function register(parent: Command): Command {
  return withKeyOption(
    withBodyOptions(
      withStampOptions(
        connectionOptions(
          sourceOptions(
            sizeOptions(
              parent
                .command("create")
                .description(
                  "Create a workload in the stamp from its API body (see --print-schema)",
                )
                .option("--name <name>", "its name, unique within the stamp")
                .option(
                  "--type <type>",
                  "service, worker, cron (a scheduled job) or frontend",
                )
                .option(
                  "--repo <id>",
                  "the git provider's id of the repository it is built from",
                )
                .option(
                  "--git-installation <id>",
                  "the organization's git installation that reaches the repository",
                )
                .option(
                  "--build-size <size>",
                  `how much memory its builds get: ${BUILD_SIZES.join(", ")} (default: ${DEFAULT_BUILD_SIZE})`,
                  parseBuildSize,
                ),
            ),
          ),
        ),
      ),
    ),
  )
    .addHelpText(
      "after",
      "\nWhat no flag or file gives is the platform's default: the size and machine tier (none for a static\n" +
        `frontend), build size ${DEFAULT_BUILD_SIZE}, and the stamp's environment's suggested branch with the default auto\n` +
        "deploy and triggers. In a protected environment auto deploy starts off: a person deploys each build there.\n" +
        "A frontend connects to none of the stamp's databases and key-value stores unless --connections or --connect\n" +
        "says so (a static one always to none); every other type connects to all of them. For example:\n" +
        "  singlegate workloads create --stamp staging.us-east --name web --type service \\\n" +
        "    --repo <repo id> --git-installation <id> --branch release --trigger 'tag:v*' --connect database:orders",
    )
    .action((_opts, cmd: Command) => runCommand(cmd, {}, createWorkload));
}
