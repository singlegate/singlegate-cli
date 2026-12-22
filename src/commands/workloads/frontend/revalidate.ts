import type { Command } from "commander";
import {
  collect,
  runCommand,
  withStampOptions,
  type CommandOptions,
} from "../../../helpers/common.helpers";
import {
  revalidateBody,
  type RevalidateFlags,
} from "../../../helpers/workloads.frontend.helpers";
import { expectStatus } from "../../../api/client";
import type { CommandInputs } from "../../../inputs/commandInputs";
import { workloadName, workloadTarget } from "../../../inputs/targets";
import { info, printJson } from "../../../output/print";

type RevalidateOptions = CommandOptions & RevalidateFlags;

/**
 * marks a frontend's cached pages stale by path, path prefix or cache tag, or all of them, e.g. from CI or a CMS
 * webhook, so the next visitor (or, with --eager, the platform right away) gets a freshly rendered page. A frontend
 * whose pages vary by hostname needs the hosts named
 */
async function revalidate(
  inputs: CommandInputs,
  opts: RevalidateOptions,
): Promise<void> {
  const body = revalidateBody(opts);
  const { api } = inputs;
  const params = await workloadTarget(inputs);
  const name = await workloadName(inputs);
  const result = expectStatus(
    await api.POST(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/revalidate",
      { params: { path: params }, body },
    ),
    200,
  );
  if (opts.json) {
    printJson(result);
    return;
  }
  info(
    `Marked ${result.invalidated} cached page${result.invalidated === 1 ? "" : "s"} stale on ${name}.`,
  );
}

/** adds `revalidate` to `workloads frontend`, and returns it */
export function register(parent: Command): Command {
  return withStampOptions(
    parent
      .command("revalidate [workload]")
      .description(
        "Mark cached pages stale by path, path prefix or cache tag, or all of them",
      )
      .option(
        "--host <hostname>",
        "a host to revalidate on (repeatable): needed when the frontend keeps pages per hostname, refused otherwise",
        collect,
        [],
      )
      .option("--path <path>", "a path to revalidate (repeatable)", collect, [])
      .option(
        "--path-prefix <prefix>",
        "every page under this path (repeatable)",
        collect,
        [],
      )
      .option(
        "--tag <tag>",
        "a cache tag to revalidate (repeatable)",
        collect,
        [],
      )
      .option("--all-pages", "every stored page")
      .option(
        "--eager",
        "regenerate the pages now instead of on their next request",
      ),
  ).action((workload: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { workload }, revalidate),
  );
}
