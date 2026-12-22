import { spawn } from "node:child_process";
import type { Command } from "commander";
import {
  MACHINE_TIERS,
  type MachineTier,
  KV_STORE_ACCESS_ROLES,
  type KvStoreAccessRole,
} from "../constants/apiValues";
import { kvStoreUrlVariable } from "../output/connectionVariables";
import { CliError, EXIT } from "../errors";
import {
  identityUpdateBody,
  type IdentityUpdateFlags,
  parsePositiveInt,
  sessionReason,
  withStampOptions,
  type CommandOptions,
} from "./common.helpers";
import { expectStatus } from "../api/client";
import {
  openKvStoreSession,
  type KvStoreSession,
} from "../broker/kvStoreSession";
import type { CommandInputs } from "../inputs/commandInputs";
import { defineInput, type Choice } from "../inputs/input";
import { KV_STORE } from "../inputs/resources";
import { stampTarget } from "../inputs/targets";
import { info } from "../output/print";
import {
  SESSION_REASON_HELP,
  SESSION_TTL_LIMITS_HELP,
} from "../constants/session";

/** the flags of `kv update`: the store's name and variable prefix, and the machines it runs on */
export type KvStoreUpdateFlags = IdentityUpdateFlags & {
  machineTier?: string;
};

/** what `kv update` may change of a store, as it is now */
type CurrentKvStore = {
  name: string;
  envPrefix: string;
  machineTier: MachineTier;
};

/** the PATCH body of `kv update` */
export type KvStoreUpdateBody = {
  name?: string;
  envPrefix?: string;
  machineTier?: MachineTier;
};

/** --machine-tier as one of the tiers; anything else is a usage error that names them */
function parseMachineTier(given: string): MachineTier {
  const tier = MACHINE_TIERS.find((candidate) => candidate === given);
  if (!tier) {
    throw new CliError(
      `--machine-tier must be one of ${MACHINE_TIERS.join(", ")}.`,
      EXIT.usage,
    );
  }
  return tier;
}

/**
 * the PATCH body of `kv update`: only the fields given that differ from the store's. A new variable prefix needs
 * --yes (identityUpdateBody); a new machine tier restarts the store onto that tier's machines. Nothing to change is
 * refused
 */
export function kvStoreUpdateBody(opts: {
  flags: KvStoreUpdateFlags;
  current: CurrentKvStore;
  /** the workloads a new prefix restarts */
  consumers: { name: string }[];
}): KvStoreUpdateBody {
  const { flags, current, consumers } = opts;
  const body: KvStoreUpdateBody = {};
  const machineTier =
    flags.machineTier === undefined
      ? undefined
      : parseMachineTier(flags.machineTier);
  if (machineTier !== undefined && machineTier !== current.machineTier) {
    body.machineTier = machineTier;
  }
  const changesIdentity =
    flags.name !== undefined ||
    (flags.envPrefix !== undefined && flags.envPrefix !== current.envPrefix);
  if (changesIdentity) {
    Object.assign(
      body,
      identityUpdateBody({
        kind: "KV store",
        flags,
        current,
        urlVariable: kvStoreUrlVariable,
        consumers,
      }),
    );
  }
  if (Object.keys(body).length === 0) {
    throw new CliError(
      "Nothing to change: pass --name, --env-prefix and/or --machine-tier",
      EXIT.usage,
    );
  }
  return body;
}

/** what `kv connect` and `kv cli` take to open a session */
export interface SessionOptions extends CommandOptions {
  role?: string;
  port: string;
  ttl?: string;
  reason?: string;
}

/** what each access level of a store session may do, as the question shows it */
const KV_STORE_ACCESS_ROLE_LABELS: Record<KvStoreAccessRole, string> = {
  read: "read: reading commands only",
  write: "write: what workloads may do",
};

/** the access level of a store session: --role, or chosen */
const KV_STORE_ACCESS_ROLE = defineInput({
  name: "role",
  noun: "access level",
  question: "Which access level?",
  needs: [],
  lookUp: true,
  choices: () =>
    Promise.resolve(
      KV_STORE_ACCESS_ROLES.map((role): Choice<KvStoreAccessRole> => ({
        value: role,
        label: KV_STORE_ACCESS_ROLE_LABELS[role],
        data: role,
      })),
    ),
});

/** the store and a brokered session to it, ready for clients on the returned listener */
export async function openSession(inputs: CommandInputs, opts: SessionOptions) {
  const port = parsePositiveInt(opts.port, "--port", true);
  const ttlSeconds = opts.ttl ? parsePositiveInt(opts.ttl, "--ttl") : undefined;
  const { slug } = (await inputs.resolve(KV_STORE)).store;
  const { role } = await inputs.resolve(KV_STORE_ACCESS_ROLE);
  const target = { ...(await stampTarget(inputs)), kvStoreSlug: slug };
  const reason = await sessionReason(inputs, opts.reason);
  // the session stays open, so the command that needs no question is printed now
  inputs.printCommand();
  const { session, api } = inputs.signedIn;
  const store = expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/kv-stores/{kvStoreSlug}",
      { params: { path: target } },
    ),
    200,
  );
  info(`Opening ${role} access to ${store.name}…`);
  const opened: KvStoreSession = await openKvStoreSession({
    api,
    session,
    target,
    role,
    ttlSeconds,
    reason,
    port,
  });
  return { store, opened };
}

/** adds the options of a store session: its access level, local port, lifetime and reason */
export const withSessionOptions = (command: Command) =>
  withStampOptions(command)
    .option(
      "--role <level>",
      "access level: read (reading commands only) or write (what workloads may do); asked for when not given",
    )
    .option(
      "--port <port>",
      "local port to listen on (0 picks a free one)",
      "0",
    )
    .option(
      "--ttl <seconds>",
      `how long the session lasts (${SESSION_TTL_LIMITS_HELP})`,
    )
    .option("--reason <text>", SESSION_REASON_HELP);

/** the clients `kv cli` tries, in order: Valkey's own, then Redis's */
export const KV_CLIENTS = ["valkey-cli", "redis-cli"] as const;

/** runs the first installed client, signed in through the session; the password goes in its environment */
export function runClient(
  opened: KvStoreSession,
  clients: readonly string[],
): Promise<number> {
  const [command, ...fallbacks] = clients;
  const { port } = opened.listener;
  return new Promise<number>((resolve, reject) => {
    const child = spawn(
      command,
      [
        "-h",
        "127.0.0.1",
        "-p",
        String(port),
        "--user",
        opened.credentials.username,
      ],
      {
        stdio: "inherit",
        // both clients read the password from their environment, so it never shows in the process list
        env: {
          ...process.env,
          VALKEYCLI_AUTH: opened.credentials.password,
          REDISCLI_AUTH: opened.credentials.password,
        },
      },
    );
    // the client handles Ctrl+C itself; the CLI stays until it exits
    const ignoreInterrupt = () => undefined;
    process.on("SIGINT", ignoreInterrupt);
    child.on("error", (error: NodeJS.ErrnoException) => {
      process.off("SIGINT", ignoreInterrupt);
      if (error.code === "ENOENT" && fallbacks.length > 0) {
        resolve(runClient(opened, fallbacks));
        return;
      }
      reject(
        error.code === "ENOENT"
          ? new CliError(
              `Neither ${KV_CLIENTS.join(" nor ")} is installed. Install one, or use \`singlegate kv connect\` with another client.`,
            )
          : error,
      );
    });
    child.on("exit", (code) => {
      process.off("SIGINT", ignoreInterrupt);
      resolve(code ?? EXIT.failure);
    });
  });
}
