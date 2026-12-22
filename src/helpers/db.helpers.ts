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
import type { ApiResponseBody } from "../api/types";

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
  const { database: slug } = await inputs.resolve(DATABASE);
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
  return { slug, database, opened };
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

/** what getDatabaseDefaults offers a new database */
export type DatabaseDefaults = ApiResponseBody<"getDatabaseDefaults", 200>;

/**
 * a create body with its variable prefix: the one given (in the file or --env-prefix, empty for none), else the
 * API's default from getDatabaseDefaults, as the console fills it in. The API requires it and never fills it in
 */
export function withDefaultEnvPrefix(
  body: Record<string, unknown>,
  defaults: DatabaseDefaults,
): Record<string, unknown> {
  if (body.envPrefix !== undefined) {
    return body;
  }
  return { ...body, envPrefix: defaults.envPrefix };
}
