import type { Command } from "commander";
import { printList } from "../../output/print";
import { SHORT_SHA_LENGTH } from "../../constants/builds";
import type { CommandInputs } from "../../inputs/commandInputs";
import { workloadTarget } from "../../inputs/targets";
import {
  runCommand,
  withStampOptions,
  type CommandOptions,
} from "../../helpers/common.helpers";
import {
  buildDeployNote,
  listWorkloadBuilds,
} from "../../helpers/workloads.helpers";

/** the workload's builds, newest first, each with what happened to its automatic deploy */
async function listBuilds(
  inputs: CommandInputs,
  opts: CommandOptions,
): Promise<void> {
  const { api } = inputs;
  const params = await workloadTarget(inputs);
  printList(
    await listWorkloadBuilds(api, params),
    Boolean(opts.json),
    (build) => ({
      number: build.buildNumber,
      ref: build.ref,
      commit: build.commitSha.slice(0, SHORT_SHA_LENGTH),
      status: build.status,
      created: build.createdAt,
      note: buildDeployNote(build),
    }),
    [
      ["number", "build"],
      ["ref", "branch or tag"],
      ["commit", "commit"],
      ["status", "status"],
      ["created", "created"],
      ["note", "deploy"],
    ],
  );
}

/** adds `builds` to `workloads`, and returns it */
export function register(parent: Command): Command {
  return withStampOptions(
    parent
      .command("builds [workload]")
      .description(
        "List a workload's builds, and why one was not deployed by itself (a protected environment, auto deploy off)",
      ),
  ).action((workload: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { workload }, listBuilds),
  );
}
