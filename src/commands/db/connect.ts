import type { Command } from "commander";
import { formatSignInInstructions } from "../../broker/signIn";
import type { CommandInputs } from "../../inputs/commandInputs";
import { info } from "../../output/print";
import { runCommand } from "../../helpers/common.helpers";
import {
  openSession,
  type SessionOptions,
  withSessionOptions,
} from "../../helpers/db.helpers";

/** keeps a listener open for any client until Ctrl+C, then closes the session */
async function connectDatabase(
  inputs: CommandInputs,
  opts: SessionOptions,
): Promise<void> {
  const { database, opened } = await openSession(inputs, opts);
  info(
    `Listening on 127.0.0.1:${opened.listener.port} until ${opened.expiresAt.toLocaleTimeString()}. Press Ctrl+C to close.`,
  );
  for (const line of formatSignInInstructions({
    engine: database.engine,
    port: opened.listener.port,
    dbName: database.dbName,
    credentials: opened.credentials,
  }))
    info(line);

  await new Promise<void>((resolve) => {
    process.once("SIGINT", resolve);
    process.once("SIGTERM", resolve);
  });
  info("Closing access…");
  await opened.close();
}

/** adds `connect` to `db`, and returns it */
export function register(parent: Command): Command {
  return withSessionOptions(
    parent
      .command("connect [database]")
      .description(
        "Open a local port to the database for any client, with a short-lived password",
      ),
  ).action((database: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { database }, connectDatabase),
  );
}
