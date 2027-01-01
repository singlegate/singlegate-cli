import type { Command } from "commander";
import {
  collect,
  apiBody,
  runCommand,
  withProjectOptions,
  printWriteResult,
  sendWrite,
  withIdempotencyKey,
  withKeyOption,
  type WriteOptions,
} from "../../helpers/common.helpers";
import {
  copyBranches,
  stampProjectEnvironment,
} from "../../helpers/stamps.helpers";

import { expectStatus } from "../../api/client";
import { listAll } from "../../api/listAll";
import type { CommandInputs } from "../../inputs/commandInputs";
import { COPY_SOURCE_STAMP, COPY_TARGET_STAMP } from "../../inputs/context";
import { projectTarget } from "../../inputs/targets";

/** what `stamps copy` takes */
type CopyStampOptions = WriteOptions & { branch: string[] };

/**
 * copies what the project has in one stamp into another it holds nothing in: its workloads, databases, key-value
 * stores and volumes, with their settings and variables. Each workload's copy follows its --branch, else the target's
 * suggested branch; secret values are left missing until someone sets them
 */
async function copyStamp(
  inputs: CommandInputs,
  opts: CopyStampOptions,
): Promise<void> {
  const { api } = inputs;
  const project = await projectTarget(inputs);
  const { source, to } = await inputs.resolve(
    COPY_SOURCE_STAMP,
    COPY_TARGET_STAMP,
  );
  // the target's environment comes with the project's own stamp list, which a token limited to the project reaches
  const [workloads, usableStamps] = await Promise.all([
    listAll(
      api,
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads",
      { params: { path: { ...project, stampSlug: source } } },
    ),
    api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps",
      { params: { path: project } },
    ),
  ]);
  const body = apiBody<"copyProjectStamp">({
    targetStampSlug: to,
    workloads: copyBranches(
      workloads,
      stampProjectEnvironment(expectStatus(usableStamps, 200), to)
        .suggestedBranch,
      opts.branch,
    ),
  });
  await withIdempotencyKey(opts, async (key) => {
    const copy = expectStatus(
      await sendWrite(key, (request) =>
        api.POST(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/copy",
          {
            params: { path: { ...project, stampSlug: source } },
            body,
            ...request,
          },
        ),
      ),
      201,
    );
    const missing =
      copy.missingSecretValues > 0
        ? ` ${copy.missingSecretValues} secret values were not copied: set each with \`singlegate env set NAME --secret --stamp ${copy.stamp.slug}\` (\`singlegate env list\` marks them missing); until then the workloads that receive one are not deployed.`
        : "";
    printWriteResult(
      copy,
      key,
      opts,
      `Copied ${source} into ${copy.stamp.slug}: ${copy.workloads.length} workloads, ${copy.databases.length} databases, ${copy.kvStores.length} KV stores, ${copy.volumes.length} volumes. Automatic deploy is off and nothing builds: \`singlegate workloads build\` and \`singlegate workloads deploy\` release each workload.${missing}`,
    );
  });
}

/** adds `copy` to `stamps`, and returns it */
export function register(parent: Command): Command {
  return withKeyOption(
    withProjectOptions(
      parent
        .command("copy [source]")
        .description(
          "Copy what a project has in one stamp into another it holds nothing in: workloads, databases, KV stores and volumes, with their settings and variables. Data, domains and builds are not copied, secret values are left missing, automatic deploy is off and nothing builds",
        )
        .option(
          "--to <stamp>",
          "the stamp to copy into, e.g. production.eu-west (`singlegate stamps available` lists them; else asked)",
        )
        .option(
          "--branch <workload=branch>",
          "the branch a workload's copy follows, by the source workload's name (repeatable; default: the target environment's suggested branch, required where it has none)",
          collect,
          [],
        ),
    ),
  ).action((source: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { source }, copyStamp),
  );
}
