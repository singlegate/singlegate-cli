import type { Command } from "commander";
import { expectStatus } from "../../api/client";
import { runTerminal, TerminalRefusedError } from "../../broker/terminal";
import type { CommandInputs } from "../../inputs/commandInputs";
import { workloadName, workloadTarget } from "../../inputs/targets";
import { CliError, EXIT } from "../../errors";
import { info } from "../../output/print";
import {
  runCommand,
  sessionReason,
  withStampOptions,
  type CommandOptions,
} from "../../helpers/common.helpers";
import {
  SESSION_REASON_HELP,
  SESSION_TTL_LIMITS_HELP,
} from "../../constants/session";
import {
  parseTtl,
  revokeContainerSession,
} from "../../helpers/workloads.helpers";

interface ShellOptions extends CommandOptions {
  replica?: string;
  ttl?: string;
  reason?: string;
}

/** opens a shell in one of the workload's containers, until it exits; exits with the shell's code */
async function openShell(
  inputs: CommandInputs,
  opts: ShellOptions,
): Promise<void> {
  const ttlSeconds = parseTtl(opts.ttl);
  const params = await workloadTarget(inputs);
  const name = await workloadName(inputs);
  const reason = await sessionReason(inputs, opts.reason);
  // the shell stays open, so the command that needs no question is printed now
  inputs.printCommand();
  const { session, api } = inputs.signedIn;

  info(`Opening a shell in ${name}…`);
  const containerSession = expectStatus(
    await api.POST(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/container-sessions",
      {
        params: { path: params },
        body: { replica: opts.replica, ttlSeconds, reason },
      },
    ),
    201,
  );
  // the API sends dates as ISO strings
  const expiresAt = new Date(containerSession.expiresAt);
  info(
    `Connected to replica ${containerSession.replicaName} until ${expiresAt.toLocaleTimeString()}. Type exit to leave.`,
  );

  try {
    const result = await runTerminal({
      apiUrl: session.apiUrl,
      environment: session.environment,
      token: session.token,
      sessionId: containerSession.id,
      expiresAt,
      notify: info,
      input: process.stdin,
      output: process.stdout,
    });
    if (result.message) info(result.message);
    process.exitCode = result.code ?? EXIT.failure;
  } catch (error) {
    if (error instanceof TerminalRefusedError) {
      throw new CliError(
        `Singlegate refused the shell (status ${error.status}). The session may have expired; run the command again.`,
      );
    }
    throw error;
  } finally {
    await revokeContainerSession(api, params, containerSession.id);
  }
}

/** adds `shell` to `workloads`, and returns it */
export function register(parent: Command): Command {
  return withStampOptions(
    parent
      .command("shell [workload]")
      .description(
        "Open a shell in one of the workload's running replicas in the environment (needs the developer or admin role)",
      ),
  )
    .option(
      "--replica <name>",
      "the replica to open (default: the newest running one)",
    )
    .option(
      "--ttl <seconds>",
      `how long the session may last (${SESSION_TTL_LIMITS_HELP})`,
    )
    .option("--reason <text>", SESSION_REASON_HELP)
    .action((workload: string | undefined, _opts, cmd: Command) =>
      runCommand(cmd, { workload }, openShell),
    );
}
