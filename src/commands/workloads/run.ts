import type { Command } from "commander";
import { expectStatus } from "../../api/client";
import { INTERRUPTED_EXIT } from "../../constants/inputs";
import { RUN_REASON_HELP, RUN_TIMEOUT_HELP } from "../../constants/runs";
import type { CommandInputs } from "../../inputs/commandInputs";
import { workloadName, workloadTarget } from "../../inputs/targets";
import { info } from "../../output/print";
import {
  printWriteResult,
  runCommand,
  sendWrite,
  sessionReason,
  withIdempotencyKey,
  withKeyOption,
  withStampOptions,
  type WriteOptions,
} from "../../helpers/common.helpers";
import { parseDuration } from "../../helpers/workloads.helpers";
import {
  endedRun,
  printRunLog,
  readWorkloadRun,
  runCommandLine,
  runGoesOnLines,
  runOutcome,
  type WorkloadRun,
} from "../../helpers/workloads.runs.helpers";

interface RunOptions extends WriteOptions {
  timeout?: string;
  reason?: string;
  detach?: boolean;
}

/**
 * runs a command once in the workload's deployed image, prints its output as it is written, and exits with the
 * command's exit code. --detach returns once the run is started, a success (exit code 0); Ctrl-C stops following,
 * an interruption (INTERRUPTED_EXIT). Both leave the run going and say how to read and stop it
 */
async function run(
  inputs: CommandInputs,
  opts: RunOptions,
  command: string,
): Promise<void> {
  const givenTimeout =
    opts.timeout === undefined
      ? undefined
      : parseDuration(opts.timeout, "--timeout");
  const params = await workloadTarget(inputs);
  const name = await workloadName(inputs);
  const reason = await sessionReason(inputs, opts.reason);
  // a followed run stays open, so the command that needs no question is printed now
  inputs.printCommand();
  const { api } = inputs;

  // the API requires the time limit and fills none in: what --timeout does not give is the defaults route's
  let timeoutSeconds = givenTimeout;
  if (timeoutSeconds === undefined) {
    const { workloadSlug: _workloadSlug, ...stampParams } = params;
    const defaults = expectStatus(
      await api.GET(
        "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workload-defaults",
        { params: { path: stampParams } },
      ),
      200,
    );
    timeoutSeconds = defaults.runTimeoutSeconds;
  }
  const body = { command, timeoutSeconds, reason };

  // assigned by the write below, which either returns the run or throws
  let created!: { run: WorkloadRun; key: string };
  await withIdempotencyKey(opts, async (key) => {
    const started = expectStatus(
      await sendWrite(key, (request) =>
        api.POST(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/runs",
          { params: { path: params }, body, ...request },
        ),
      ),
      201,
    );
    created = { run: started, key };
  });
  const goesOn = runGoesOnLines(name, created.run.id);

  if (opts.detach) {
    printWriteResult(
      created.run,
      created.key,
      opts,
      `Run ${created.run.id} of ${name} is ${created.run.status}.\n${goesOn}`,
    );
    return;
  }

  info(`Running in ${name} (run ${created.run.id}); Ctrl-C leaves it running…`);
  const target = { ...params, workloadRunId: created.run.id };
  const detach = () => {
    info(`\nStopped following; run ${created.run.id} goes on.\n${goesOn}`);
    process.exit(INTERRUPTED_EXIT);
  };
  process.once("SIGINT", detach);
  let ended: WorkloadRun;
  try {
    await printRunLog(api, target, name, opts, true);
    ended = await endedRun(() => readWorkloadRun(api, target), name);
  } finally {
    process.removeListener("SIGINT", detach);
  }
  const outcome = runOutcome(ended);
  printWriteResult(ended, created.key, opts, outcome.line);
  process.exitCode = outcome.exitCode;
}

/** adds `run` to `workloads`, and returns it */
export function register(parent: Command): Command {
  return withKeyOption(
    withStampOptions(
      parent
        .command("run [workload]")
        .usage("[options] [workload] -- <command...>")
        // the command's words follow the workload; runCommandLine tells them apart
        .allowExcessArguments()
        .description(
          "Run a command once in the workload's deployed image, after --: a backfill, a migration, a script (needs deploy access)",
        ),
    ),
  )
    .option("--timeout <duration>", RUN_TIMEOUT_HELP)
    .option("--reason <text>", RUN_REASON_HELP)
    .option(
      "--detach",
      "start the run and return, without following its output (exit code 0 once it is started)",
    )
    .addHelpText(
      "after",
      "\nThe command runs with `/bin/sh -c` in the image of the workload's active release, with the workload's\n" +
        "variables, connections and size, in a replica of its own that serves no traffic and mounts no volumes.\n" +
        "Several words after -- are quoted for that shell; to use its syntax, give one quoted word:\n" +
        "  singlegate workloads run web -- node scripts/backfill.js --since 2026-01-01\n" +
        "  singlegate workloads run web -- 'node scripts/a.js && node scripts/b.js'\n" +
        "It exits with the command's exit code, and with 1 when the run failed without one or was canceled.\n" +
        "Ctrl-C stops following and leaves the run going (exit code 130); --detach starts it and returns\n" +
        "(exit code 0), so `run --detach -- … && next` goes on. A run is never retried, so write\n" +
        "commands that are safe to run twice. The command is kept and shown to everyone who may view the\n" +
        "workload: keep secrets in its variables (`singlegate env set NAME --secret`), not in the command.\n" +
        "`singlegate workloads runs` lists a workload's runs.",
    )
    .action(async (_workload: string | undefined, _opts, cmd: Command) => {
      const line = runCommandLine(cmd.args, process.argv.slice(2));
      await runCommand<RunOptions>(
        cmd,
        { workload: line.workload },
        (inputs, opts) => run(inputs, opts, line.command),
      );
    });
}
