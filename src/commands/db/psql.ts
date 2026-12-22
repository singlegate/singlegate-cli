import type { Command } from "commander";
import { shellQuote } from "../../inputs/shellQuote";
import { spawn } from "node:child_process";
import { clientInvocation } from "../../broker/signIn";
import type { CommandInputs } from "../../inputs/commandInputs";
import { CliError, EXIT } from "../../errors";
import { runCommand } from "../../helpers/common.helpers";
import {
  openSession,
  type SessionOptions,
  withSessionOptions,
} from "../../helpers/db.helpers";

/** runs psql (or mysql) signed in through the session, then closes it; exits with the client's code */
async function runDatabaseClient(
  inputs: CommandInputs,
  opts: SessionOptions,
): Promise<void> {
  const { database, opened } = await openSession(inputs, opts);
  const invocation = clientInvocation({
    engine: database.engine,
    port: opened.listener.port,
    dbName: database.dbName,
    credentials: opened.credentials,
  });

  const exitCode = await new Promise<number>((resolve, reject) => {
    const child = spawn(invocation.command, invocation.args, {
      stdio: "inherit",
      env: { ...process.env, ...invocation.env },
    });
    // the client handles Ctrl+C itself; the CLI stays until it exits
    const ignoreInterrupt = () => undefined;
    process.on("SIGINT", ignoreInterrupt);
    child.on("error", (error: NodeJS.ErrnoException) => {
      process.off("SIGINT", ignoreInterrupt);
      reject(
        error.code === "ENOENT"
          ? new CliError(
              `${invocation.command} is not installed. Install it, or use \`singlegate db connect ${shellQuote(database.name)}\` with another client.`,
            )
          : error,
      );
    });
    child.on("exit", (code) => {
      process.off("SIGINT", ignoreInterrupt);
      resolve(code ?? EXIT.failure);
    });
  }).finally(() => opened.close());

  process.exitCode = exitCode;
}

/** adds `psql` to `db`, and returns it */
export function register(parent: Command): Command {
  return withSessionOptions(
    parent
      .command("psql [database]")
      .description(
        "Open psql (or mysql) signed in to the database; closes access on exit",
      ),
  ).action((database: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { database }, runDatabaseClient),
  );
}
