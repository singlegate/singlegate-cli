import type { WorkloadRunStatus } from "./apiValues";

/** the statuses of a one-off run that has not ended yet */
export const RUN_IN_PROGRESS_STATUSES: readonly WorkloadRunStatus[] = [
  "queued",
  "starting",
  "running",
];

/** how many of a workload's runs `workloads runs list` shows, and a question offers: its newest */
export const RUNS_LISTED = 50;

/** the most characters of a run's command a table or a question shows; the rest is cut */
export const RUN_COMMAND_SHOWN_LENGTH = 48;

/** what ends a command that was cut to fit */
export const CUT_MARK = "…";

/** how long `workloads run` waits between reads of a run whose output ended, until its result is recorded */
export const RUN_END_POLL_MS = 1_000;

/** how many times `workloads run` reads a run whose output ended before it gives up on its result */
export const RUN_END_POLL_ATTEMPTS = 30;

/** The help of `workloads run`'s --reason option. */
export const RUN_REASON_HELP =
  "why the command is run; kept with the run and the audit log. Required by Singlegate (asked for when not given)";

/** The help of `workloads run`'s --timeout option. The default and the most are the API's, which names them when it refuses one. */
export const RUN_TIMEOUT_HELP =
  "the command's time limit, e.g. 90m, 2h or a number of seconds; at the limit it is stopped and the run fails (default: the API's)";
