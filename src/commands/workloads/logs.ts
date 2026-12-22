import type { Command } from "commander";
import { shellQuote } from "../../inputs/shellQuote";
import { REPLICA_STATUS_LABELS } from "../../constants/labels";
import { LOG_FOLLOW_MAX_MINUTES } from "../../constants/logs";
import type { ApiResponseBody } from "../../api/types";
import { expectStatus, type Api } from "../../api/client";
import type { CommandInputs } from "../../inputs/commandInputs";
import {
  workloadName,
  workloadTarget,
  type WorkloadTarget,
} from "../../inputs/targets";
import { CliError } from "../../errors";
import { info, printJson, printTable } from "../../output/print";
import {
  parsePositiveInt,
  runCommand,
  withStampOptions,
  type CommandOptions,
} from "../../helpers/common.helpers";
import {
  parseDuration,
  readLogPage,
  type LogPage,
  type LogQuery,
} from "../../helpers/workloads.helpers";

type WorkloadReplica = ApiResponseBody<
  "listWorkloadReplicas",
  200
>["replicas"][number];

interface LogsOptions extends CommandOptions {
  follow?: boolean;
  since?: string;
  tail?: string;
  replica?: string;
  container?: string;
  previous?: boolean;
  timestamps?: boolean;
  replicas?: boolean;
}

/** the workload's replicas in the environment's region, with their processes and statuses */
async function listReplicas(
  api: Api,
  params: WorkloadTarget,
  json: boolean,
): Promise<void> {
  const { replicas } = expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/replicas",
      { params: { path: params } },
    ),
    200,
  );
  if (json) {
    printJson(replicas);
    return;
  }
  // statuses in the platform's words (D11); the reason behind one as the cluster gave it, under details
  const rows = replicas.flatMap((replica: WorkloadReplica) =>
    replica.containers.map((container) => ({
      replica: replica.name,
      process: container.init
        ? `${container.name} (setup step)`
        : container.name,
      status: REPLICA_STATUS_LABELS[container.status],
      restarts: container.restartCount,
      created: new Date(replica.createdAt).toLocaleString(),
      details: container.details ?? "",
    })),
  );
  printTable(rows, [
    ["replica", "replica"],
    ["process", "process"],
    ["status", "status"],
    ["restarts", "restarts"],
    ["created", "created"],
    ["details", "details"],
  ]);
}

/** writes a page's lines: text for people, one JSON object per line with --json */
function printPage(page: LogPage, opts: LogsOptions): void {
  for (const entry of page.entries) {
    if (opts.json) {
      process.stdout.write(
        `${JSON.stringify({ time: entry.time, replica: page.replica, container: page.container, text: entry.text })}\n`,
      );
    } else if (opts.timestamps) {
      process.stdout.write(`${entry.time} ${entry.text}\n`);
    } else {
      process.stdout.write(`${entry.text}\n`);
    }
  }
}

/** the query of the first read, from the flags; the API refuses a tail or a time past what it allows */
function firstQuery(opts: LogsOptions): LogQuery {
  return {
    replica: opts.replica,
    container: opts.container,
    previous: opts.previous,
    tail:
      opts.tail === undefined
        ? undefined
        : parsePositiveInt(opts.tail, "--tail"),
    sinceSeconds:
      opts.since === undefined
        ? undefined
        : parseDuration(opts.since, "--since"),
  };
}

/** prints the workload's logs; with --follow, keeps printing new lines until the replica stops or time runs out */
async function showLogs(
  inputs: CommandInputs,
  opts: LogsOptions,
): Promise<void> {
  const { api } = inputs;
  const params = await workloadTarget(inputs);
  const name = await workloadName(inputs);
  // a followed log stays open, so the command that needs no question is printed now
  inputs.printCommand();
  if (opts.replicas) {
    await listReplicas(api, params, Boolean(opts.json));
    return;
  }

  const follow = Boolean(opts.follow);
  const stopAt = Date.now() + LOG_FOLLOW_MAX_MINUTES * 60_000;
  const query = firstQuery(opts);
  let page = await readLogPage(api, params, query, follow);
  if (!opts.json) info(`Logs of ${page.replica}/${page.container}:`);
  printPage(page, opts);

  // more is waiting after a cut page; following, read on until the replica stops printing
  while (page.truncated || (follow && !page.stopped && Date.now() < stopAt)) {
    const waitForMore = follow && !page.truncated;
    // until the process prints its first line there is no cursor, so the read is asked for again
    const next = page.cursor
      ? { after: page.cursor, wait: waitForMore }
      : { ...query, wait: waitForMore };
    const previousCursor = page.cursor;
    page = await readLogPage(api, params, next, follow);
    if (page.skipped) {
      info(
        "Some lines were left out: the process printed more within one second than one read carries.",
      );
    }
    printPage(page, opts);
    // a cut page that did not move the cursor would be read again forever
    if (page.truncated && page.cursor === previousCursor) {
      throw new CliError(
        "The log did not move on after a full read; run the command again with --since to start later.",
      );
    }
  }

  if (page.replicaGone) {
    info(
      `Replica ${page.replica} is gone. Run \`singlegate workloads logs ${shellQuote(name)} --replicas\` to see the workload's replicas now.`,
    );
  } else if (follow && page.stopped) {
    info(
      `${page.replica}/${page.container} has stopped; nothing more will be printed.`,
    );
  } else if (follow) {
    info(
      `Stopped following after ${LOG_FOLLOW_MAX_MINUTES} minutes; run the command again to continue.`,
    );
  }
}

/** adds `logs` to `workloads`, and returns it */
export function register(parent: Command): Command {
  return withStampOptions(
    parent
      .command("logs [workload]")
      .description(
        "Print what a workload's replicas in the environment write to stdout and stderr (needs the logs permission: developers and admins have it)",
      ),
  )
    .option(
      "-f, --follow",
      `keep printing new lines (up to ${LOG_FOLLOW_MAX_MINUTES} minutes)`,
    )
    .option(
      "--since <duration>",
      "only lines from this long ago, e.g. 10m or 2h",
    )
    .option("--tail <lines>", "lines from the end (default: the API's)")
    .option(
      "--replica <id>",
      "the replica to read, by its id (default: the newest running one)",
    )
    .option(
      "--container <name>",
      "the process to read: a helper process or setup step by name (default: the app itself)",
    )
    .option(
      "--previous",
      "what it printed before the last restart, after a crash",
    )
    .option("--timestamps", "start each line with the time it was written")
    .option(
      "--replicas",
      "list the workload's replicas, their processes and statuses instead",
    )
    .action((workload: string | undefined, _opts, cmd: Command) =>
      runCommand(cmd, { workload }, showLogs),
    );
}
