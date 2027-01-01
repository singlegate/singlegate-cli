import type { Command } from "commander";
import {
  DATABASE_ACCESS_ROLES,
  type DatabaseAccessRole,
} from "../constants/apiValues";
import { expectStatus } from "../api/client";
import {
  openDatabaseSession,
  type DatabaseSession,
} from "../broker/databaseSession";
import { formatSignInInstructions } from "../broker/signIn";
import type { CommandInputs } from "../inputs/commandInputs";
import { defineInput, type Choice } from "../inputs/input";
import { DATABASE } from "../inputs/resources";
import { stampTarget } from "../inputs/targets";
import { info } from "../output/print";
import {
  parsePositiveInt,
  sessionReason,
  withStampOptions,
  type CommandOptions,
} from "./common.helpers";
import {
  SESSION_REASON_HELP,
  SESSION_TTL_LIMITS_HELP,
} from "../constants/session";
import { DATABASE_DEFAULTS } from "../constants/databases";

/** what `db connect` and `db psql` take to open a session */
export interface SessionOptions extends CommandOptions {
  role?: string;
  port: string;
  ttl?: string;
  reason?: string;
}

/** what each access level of a database session may do, as the question shows it */
const DATABASE_ACCESS_ROLE_LABELS: Record<DatabaseAccessRole, string> = {
  read: "read: query data only",
  write: "write: read and change data",
  admin: "admin: also change the schema (needs the project admin role)",
};

/** the access level of a database session: --role, or chosen */
const DATABASE_ACCESS_ROLE = defineInput({
  name: "role",
  noun: "access level",
  question: "Which access level?",
  needs: [],
  lookUp: true,
  choices: () =>
    Promise.resolve(
      DATABASE_ACCESS_ROLES.map((role): Choice<DatabaseAccessRole> => ({
        value: role,
        label: DATABASE_ACCESS_ROLE_LABELS[role],
        data: role,
      })),
    ),
});

/** the database and a brokered session to it, ready for clients on the returned listener */
export async function openSession(inputs: CommandInputs, opts: SessionOptions) {
  const port = parsePositiveInt(opts.port, "--port", true);
  const ttlSeconds = opts.ttl ? parsePositiveInt(opts.ttl, "--ttl") : undefined;
  const { slug } = (await inputs.resolve(DATABASE)).database;
  const { role } = await inputs.resolve(DATABASE_ACCESS_ROLE);
  const target = { ...(await stampTarget(inputs)), databaseSlug: slug };
  const reason = await sessionReason(inputs, opts.reason);
  // the session stays open, so the command that needs no question is printed now
  inputs.printCommand();
  const { session, api } = inputs.signedIn;
  const database = expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/databases/{databaseSlug}",
      { params: { path: target } },
    ),
    200,
  );

  info(`Opening ${role} access to ${database.name}…`);
  const opened = await openDatabaseSession({
    api,
    session,
    target,
    role,
    ttlSeconds,
    reason,
    port,
  });
  return { database, opened };
}

/** adds the options of a database session: its access level, local port, lifetime and reason */
export const withSessionOptions = (command: Command) =>
  withStampOptions(command)
    .option(
      "--role <level>",
      "access level: read, write or admin (admin needs the project admin role); asked for when not given",
    )
    .option(
      "--port <port>",
      "local port to listen on (0 picks a free one)",
      "0",
    )
    .option(
      "--ttl <seconds>",
      `how long the session accepts new connections (${SESSION_TTL_LIMITS_HELP})`,
    )
    .option("--reason <text>", SESSION_REASON_HELP);

/**
 * a create body with DATABASE_DEFAULTS' value for each of its fields that neither --file nor a flag gave (the
 * variable prefix, storage, machine tier, backup retention and deletion protection), as the console fills them in.
 * A value given is kept, an empty prefix included. The API requires each and never fills one in
 */
export function withDatabaseDefaults(
  body: Record<string, unknown>,
): Record<string, unknown> {
  const filled: Record<string, unknown> = { ...body };
  for (const [field, value] of Object.entries(DATABASE_DEFAULTS)) {
    if (filled[field] === undefined) filled[field] = value;
  }
  return filled;
}
