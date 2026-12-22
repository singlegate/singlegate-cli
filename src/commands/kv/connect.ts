import type { Command } from "commander";
import { formatKvStoreUrl } from "../../broker/kvStoreSession";
import type { CommandInputs } from "../../inputs/commandInputs";
import { info } from "../../output/print";
import { runCommand } from "../../helpers/common.helpers";
import {
  openSession,
  type SessionOptions,
  withSessionOptions,
} from "../../helpers/kv.helpers";

/** keeps a listener open for any client until Ctrl+C, then closes the session */
async function connectKvStore(
  inputs: CommandInputs,
  opts: SessionOptions,
): Promise<void> {
  const { opened } = await openSession(inputs, opts);
  const { port } = opened.listener;
  info(
    `Listening on 127.0.0.1:${port} until ${opened.expiresAt.toLocaleTimeString()}. Press Ctrl+C to close.`,
  );
  info(`  user     ${opened.credentials.username}`);
  info(`  password ${opened.credentials.password}`);
  info(`  url      ${formatKvStoreUrl(port, opened.credentials)}`);
  info(
    `  try      valkey-cli -p ${port} --user ${opened.credentials.username} --askpass`,
  );

  await new Promise<void>((resolve) => {
    process.once("SIGINT", resolve);
    process.once("SIGTERM", resolve);
  });
  info("Closing access…");
  await opened.close();
}

/** adds `connect` to `kv`, and returns it */
export function register(parent: Command): Command {
  return withSessionOptions(
    parent
      .command("connect [store]")
      .description(
        "Open a local port to the store for any client, with the session's own user",
      ),
  ).action((store: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { store }, connectKvStore),
  );
}
