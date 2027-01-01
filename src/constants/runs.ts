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

/** a one-off run's time limit, in seconds, unless --timeout gives one: an hour, as the console fills it in */
export const DEFAULT_RUN_TIMEOUT_SECONDS = 60 * 60;

/** The help of `workloads run`'s --timeout option. The most is the API's, which names it when it refuses one. */
export const RUN_TIMEOUT_HELP =
  "the command's time limit, e.g. 90m, 2h or a number of seconds; at the limit it is stopped and the run fails (default: 1h)";

/** the shape of a run's id (a UUID), by which a lone argument of `workloads runs info`, `logs` or `cancel` is told from a workload's name */
export const RUN_ID_SHAPE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** what the help of `workloads runs info`, `logs` and `cancel` says of their arguments */
export const RUN_ARGUMENTS_HELP =
  "\nGive the workload's name, then the run's id. A run's id alone is the run, and its workload is\n" +
  "asked for (an error without a terminal). A workload's name alone asks which of its runs.";
