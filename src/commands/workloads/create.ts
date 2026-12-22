import type { Command } from "commander";

import { WORKLOAD_TYPES } from "../../constants/apiValues";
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
  workloadCreateBody,
  workloadTypeDefaults,
  workloadSourceChanges,
  type WorkloadSourceFlags,
  sizeOptions,
  sourceOptions,
} from "../../helpers/workloads.helpers";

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
  WorkloadSourceFlags & {
    name?: string;
    type?: string;
    repo?: string;
    gitInstallation?: string;
    replicas?: string;
    cpu?: string;
    memory?: string;
    machineTier?: string;
  };

/**
 * creates a workload in the stamp from its API body (--file), with the flags laid over it, and for whatever neither
 * gives the stamp's defaults route's values, as the route returns them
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
  const defaults = expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workload-defaults",
      { params: { path: params } },
    ),
    200,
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
              ),
          ),
        ),
      ),
    ),
  )
    .addHelpText(
      "after",
      "\nWhat no flag or file gives comes from the API's defaults: the size and machine tier (none for a static\n" +
        "frontend), and the stamp's environment's suggested branch with the default auto deploy and triggers. In a\n" +
        "protected environment auto deploy starts off: a person deploys each build there. For example:\n" +
        "  singlegate workloads create --stamp staging.us-east --name web --type service \\\n" +
        "    --repo <repo id> --git-installation <id> --branch release --trigger 'tag:v*'",
    )
    .action((_opts, cmd: Command) => runCommand(cmd, {}, createWorkload));
}
