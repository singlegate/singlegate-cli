import type { Command } from "commander";
import { expectStatus, type Api } from "../api/client";
import type { ApiResponseBody } from "../api/types";
import { END_OF_OPTIONS } from "../constants/inputs";
import {
  CUT_MARK,
  RUN_COMMAND_SHOWN_LENGTH,
  RUN_END_POLL_ATTEMPTS,
  RUN_END_POLL_MS,
  RUN_ID_SHAPE,
  RUN_IN_PROGRESS_STATUSES,
  RUNS_LISTED,
} from "../constants/runs";
import { CliError, EXIT } from "../errors";
import type { CommandInputs } from "../inputs/commandInputs";
import { textChoice } from "../inputs/choice";
import { ORG, PROJECT, PROJECT_STAMP, WORKLOAD } from "../inputs/context";
import { defineInput } from "../inputs/input";
import { projectParams } from "../inputs/projectParams";
import { shellQuote } from "../inputs/shellQuote";
import {
  workloadName,
  workloadTarget,
  type WorkloadTarget,
} from "../inputs/targets";
import type { Row } from "../output/print";
import { runCommand, type CommandOptions } from "./common.helpers";
import { follow } from "./workloads.helpers";

/** a one-off run of a workload, as the API returns it */
export type WorkloadRun = ApiResponseBody<"getWorkloadRun", 200>;

/** a run's path parameters: its workload's, and its id */
export type WorkloadRunTarget = WorkloadTarget & { workloadRunId: string };

/**
 * what was typed for `workloads run`: the workload, when it is named, and the command, which is every word after
 * `--`. One word is the command as it is (a quoted shell line: `-- 'node a.js && node b.js'`); several are quoted so
 * the shell that runs the command reads the same words. `operands` are the line's arguments as commander gives them,
 * with the command's words last
 */
export function runCommandLine(
  operands: readonly string[],
  typed: readonly string[],
): { workload: string | undefined; command: string } {
  const end = typed.indexOf(END_OF_OPTIONS);
  const words = end === -1 ? [] : typed.slice(end + 1);
  if (words.length === 0) {
    throw new CliError(
      `Give the command to run after ${END_OF_OPTIONS}: \`singlegate workloads run web ${END_OF_OPTIONS} node scripts/backfill.js\`.`,
      EXIT.usage,
    );
  }
  const before = operands.slice(0, operands.length - words.length);
  if (before.length > 1) {
    throw new CliError(
      `Only the workload's name goes before ${END_OF_OPTIONS}; got ${before.map(shellQuote).join(" ")}.`,
      EXIT.usage,
    );
  }
  return {
    workload: before[0],
    command: words.length === 1 ? words[0] : words.map(shellQuote).join(" "),
  };
}

/** a run's command on one line, cut to what a table or a question shows */
export function shownCommand(command: string): string {
  const line = command.replace(/\s+/g, " ").trim();
  if (line.length <= RUN_COMMAND_SHOWN_LENGTH) return line;
  return `${line.slice(0, RUN_COMMAND_SHOWN_LENGTH - CUT_MARK.length)}${CUT_MARK}`;
}

/** a length of time as people read it: 45s, 2m 5s, 1h 30m */
export function durationText(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const parts: [number, string][] = [
    [Math.floor(whole / 3600), "h"],
    [Math.floor((whole % 3600) / 60), "m"],
    [whole % 60, "s"],
  ];
  const shown = parts.filter(([amount]) => amount > 0);
  if (shown.length === 0) return "0s";
  return shown.map(([amount, unit]) => `${amount}${unit}`).join(" ");
}

/**
 * how long a run's command has run: from its start to its end, or to `now` while it runs; null for one that never
 * started
 */
export function runDuration(
  run: Pick<WorkloadRun, "startedAt" | "completedAt">,
  now: Date,
): string | null {
  if (run.startedAt === null) return null;
  const end = run.completedAt === null ? now : new Date(run.completedAt);
  return durationText(
    (end.getTime() - new Date(run.startedAt).getTime()) / 1000,
  );
}

/** whether a run has not ended yet */
export function runInProgress(run: Pick<WorkloadRun, "status">): boolean {
  return RUN_IN_PROGRESS_STATUSES.includes(run.status);
}

/** the columns of `workloads runs list`, by the keys of runRow */
export const RUN_COLUMNS: [key: string, heading: string][] = [
  ["id", "run"],
  ["command", "command"],
  ["status", "status"],
  ["exitCode", "exit code"],
  ["who", "who"],
  ["started", "started"],
  ["duration", "duration"],
];

/** a run as a row of `workloads runs list` */
export function runRow(run: WorkloadRun, now: Date): Row {
  return {
    id: run.id,
    command: shownCommand(run.command),
    status: run.status,
    exitCode: run.exitCode,
    who: run.createdBy?.name,
    started: run.startedAt,
    duration: runDuration(run, now),
  };
}

/** a run as `workloads runs info` shows it: each label with its value, null where there is none */
export function runInfoRows(
  run: WorkloadRun,
  now: Date,
): [string, string | number | null][] {
  return [
    ["Run", run.id],
    ["Command", run.command],
    ["Status", run.status],
    ["Exit code", run.exitCode],
    ["Error", run.errorMessage],
    ["Reason", run.reason],
    ["Image", run.image.tag],
    ["Release", run.deploymentId],
    ["Time limit", durationText(run.timeoutSeconds)],
    ["Started by", run.createdBy?.name ?? null],
    ["Created", run.createdAt],
    ["Started", run.startedAt],
    ["Completed", run.completedAt],
    ["Duration", runDuration(run, now)],
    ["Stop asked", run.cancelRequestedAt],
  ];
}

/** the command that prints a run's output and follows it */
export function runLogsCommand(workloadName: string, runId: string): string {
  return `singlegate workloads runs logs ${shellQuote(workloadName)} ${runId} --follow`;
}

/** the command that shows a run */
export function runInfoCommand(workloadName: string, runId: string): string {
  return `singlegate workloads runs info ${shellQuote(workloadName)} ${runId}`;
}

/** what a person is told when a run goes on without them: how to read its output, and how to stop it */
export function runGoesOnLines(workloadName: string, runId: string): string {
  return [
    `Its output: ${runLogsCommand(workloadName, runId)}`,
    `Stop it:    singlegate workloads runs cancel ${shellQuote(workloadName)} ${runId}`,
  ].join("\n");
}

/**
 * how an ended run is reported, and the exit code `workloads run` ends with: 0 when the command exited 0, the
 * command's own exit code when it exited with another, and 1 when it has none (it passed its time limit, could not
 * start, lost its machine, or was canceled)
 */
export function runOutcome(
  run: Pick<WorkloadRun, "id" | "status" | "exitCode" | "errorMessage">,
): { line: string; exitCode: number } {
  if (run.status === "succeeded") {
    return { line: `Run ${run.id} succeeded.`, exitCode: 0 };
  }
  if (run.status === "canceled") {
    return { line: `Run ${run.id} was canceled.`, exitCode: EXIT.failure };
  }
  if (run.status !== "failed") {
    throw new CliError(`Run ${run.id} is ${run.status}: it has not ended.`);
  }
  if (run.exitCode !== null && run.exitCode !== 0) {
    return {
      line: `Run ${run.id} failed: the command exited with code ${run.exitCode}.`,
      exitCode: run.exitCode,
    };
  }
  return {
    line:
      run.errorMessage === null
        ? `Run ${run.id} failed.`
        : `Run ${run.id} failed: ${run.errorMessage}`,
    exitCode: EXIT.failure,
  };
}

/** what `workloads runs cancel` says of the run the API returned */
export function runCancelLine(
  run: Pick<WorkloadRun, "id" | "status">,
  workloadName: string,
): string {
  if (run.status === "canceled") return `Run ${run.id} is canceled.`;
  return `Asked run ${run.id} to stop: its command is ended and the run ends canceled moments later (\`${runInfoCommand(workloadName, run.id)}\`).`;
}

/**
 * one of the workload's one-off runs, by its id. Given, the id is sent as it is and the API answers for a wrong one;
 * left out, it is chosen among the workload's newest runs
 */
export const WORKLOAD_RUN = defineInput({
  name: "run",
  noun: "run",
  question: "Which run?",
  needs: [ORG, PROJECT, PROJECT_STAMP, WORKLOAD],
  otherWays: "as `singlegate workloads runs list` shows them",
  choices: async ({ api, values }) =>
    expectStatus(
      await api.GET(
        "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/runs",
        {
          params: {
            path: {
              ...projectParams(values),
              stampSlug: values.stamp,
              workloadSlug: values.workload.slug,
            },
            query: { limit: RUNS_LISTED },
          },
        },
      ),
      200,
    ).data.map((run) =>
      textChoice(
        run.id,
        `${run.createdAt}  ${run.status}  ${shownCommand(run.command)}`,
      ),
    ),
  none: (values) => `${values.workload.name} has no one-off runs yet.`,
});

/**
 * the arguments of `workloads runs info`, `logs` and `cancel` as typed: the workload's name then the run's id, or
 * either alone. A lone argument shaped like a run's id is the run, and the workload is then resolved as when none is
 * named; any other lone argument is the workload, and the run is asked for
 */
export function runOperands(
  first: string | undefined,
  second: string | undefined,
): {
  workload: string | undefined;
  run: string | undefined;
  runAlone: boolean;
} {
  if (first !== undefined && second === undefined && RUN_ID_SHAPE.test(first)) {
    return { workload: undefined, run: first, runAlone: true };
  }
  return { workload: first, run: second, runAlone: false };
}

/**
 * refuses a lone argument that was taken as a run's id when it is also the name of the workload that was picked: a
 * workload may be named anything, an id included, so the command asks for both rather than guess which was meant
 */
export function refuseRunIdNamingWorkload(
  run: string,
  pickedWorkloadName: string,
): void {
  if (pickedWorkloadName.toLowerCase() !== run.toLowerCase()) return;
  throw new CliError(
    `${run} is the shape of a run's id and also the name of the workload you picked, so it is taken as neither. Give both: the workload's name, then the run's id.`,
    EXIT.usage,
  );
}

/**
 * runs the action of `workloads runs info`, `logs` or `cancel` with its arguments read by runOperands, and a lone
 * run's id checked against the workload that is picked (refuseRunIdNamingWorkload)
 */
export function runOnWorkloadRun<Options extends CommandOptions>(
  command: Command,
  first: string | undefined,
  second: string | undefined,
  action: (inputs: CommandInputs, opts: Options) => Promise<void>,
): Promise<void> {
  const { workload, run, runAlone } = runOperands(first, second);
  if (!runAlone || run === undefined) {
    return runCommand(command, { workload, run }, action);
  }
  return runCommand<Options>(
    command,
    { workload, run },
    async (inputs, opts) => {
      refuseRunIdNamingWorkload(run, await workloadName(inputs));
      await action(inputs, opts);
    },
    [run],
  );
}

/** the run a command acts on: its workload, then the run */
export async function workloadRunTarget(
  inputs: CommandInputs,
): Promise<WorkloadRunTarget> {
  const params = await workloadTarget(inputs);
  const { run } = await inputs.resolve(WORKLOAD_RUN);
  return { ...params, workloadRunId: run };
}

/** reads a run */
export async function readWorkloadRun(
  api: Api,
  target: WorkloadRunTarget,
): Promise<WorkloadRun> {
  return expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/runs/{workloadRunId}",
      { params: { path: target } },
    ),
    200,
  );
}

/** resolves after the given time */
const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * the run once it has ended. Its output completes a moment before its result is recorded, so it is read again until
 * it is; a run still going after RUN_END_POLL_ATTEMPTS reads is an error that says how to check it
 */
export async function endedRun(
  read: () => Promise<WorkloadRun>,
  workloadName: string,
  wait: (ms: number) => Promise<void> = sleep,
): Promise<WorkloadRun> {
  for (let attempt = 1; ; attempt += 1) {
    const run = await read();
    if (!runInProgress(run)) return run;
    if (attempt >= RUN_END_POLL_ATTEMPTS) {
      throw new CliError(
        `Run ${run.id}'s output ended but it is still ${run.status}. Check it with \`${runInfoCommand(workloadName, run.id)}\`.`,
      );
    }
    await wait(RUN_END_POLL_MS);
  }
}

/**
 * prints a run's output: all of it as it is written until the run ends (`untilEnd`), or what is written so far.
 * Returns whether the output is complete
 */
export function printRunLog(
  api: Api,
  target: WorkloadRunTarget,
  workloadName: string,
  opts: CommandOptions,
  untilEnd: boolean,
): Promise<boolean> {
  return follow(
    (after, signal) =>
      api.GET(
        "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/runs/{workloadRunId}/log",
        {
          params: { path: target, query: { after, wait: untilEnd } },
          signal,
        },
      ),
    opts,
    runLogsCommand(workloadName, target.workloadRunId),
    !untilEnd,
  );
}
