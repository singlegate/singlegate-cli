import type { Command } from "commander";
import type { CommandInputs } from "../../inputs/commandInputs";
import { runCommand } from "../../helpers/common.helpers";
import {
  KV_CLIENTS,
  openSession,
  runClient,
  type SessionOptions,
  withSessionOptions,
} from "../../helpers/kv.helpers";

/** runs valkey-cli (or redis-cli) signed in through the session, then closes it; exits with the client's code */
async function runKvStoreClient(
  inputs: CommandInputs,
  opts: SessionOptions,
): Promise<void> {
  const { opened } = await openSession(inputs, opts);
  const exitCode = await runClient(opened, KV_CLIENTS).finally(() =>
    opened.close(),
  );
  process.exitCode = exitCode;
}

/** adds `cli` to `kv`, and returns it */
export function register(parent: Command): Command {
  return withSessionOptions(
    parent
      .command("cli [store]")
      .description(
        "Open a Redis-compatible client (valkey-cli or redis-cli) signed in to the store; closes access on exit",
      ),
  ).action((store: string | undefined, _opts, cmd: Command) =>
    runCommand(cmd, { store }, runKvStoreClient),
  );
}
