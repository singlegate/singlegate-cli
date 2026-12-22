import type { DatabaseAccessRole } from "../constants/apiValues";
import { expectStatus, type Api } from "../api/client";
import type { Session } from "../auth/session";
import type { StampTarget } from "../inputs/targets";
import { info } from "../output/print";
import { startAccessListener, type AccessListener } from "./listener";
import type { SignInCredentials } from "./signIn";

/** best effort: the session also ends on its own when it expires */
async function revoke(
  api: Api,
  params: StampTarget & { databaseSlug: string },
  accessSessionId: string,
): Promise<void> {
  try {
    await api.POST(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/databases/{databaseSlug}/access-sessions/{accessSessionId}/revoke",
      { params: { path: { ...params, accessSessionId } } },
    );
  } catch (error) {
    info(`Could not close the access session: ${(error as Error).message}`);
  }
}

export interface DatabaseSession {
  id: string;
  expiresAt: Date;
  listener: AccessListener;
  /** the sign-in, valid for new connections until the session ends */
  credentials: SignInCredentials;
  /** closes the listener and revokes the session */
  close(): Promise<void>;
}

/**
 * Opens a brokered session to a database: the access session and a local listener. Its one password
 * (an IAM token) opens connections for the whole session, which never outlasts the token.
 */
export async function openDatabaseSession(opts: {
  api: Api;
  session: Session;
  target: StampTarget & { databaseSlug: string };
  role: DatabaseAccessRole;
  ttlSeconds?: number;
  reason?: string;
  port: number;
}): Promise<DatabaseSession> {
  const { api, session, target: params } = opts;

  const created = expectStatus(
    await api.POST(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/databases/{databaseSlug}/access-sessions",
      {
        params: { path: params },
        body: {
          role: opts.role,
          ttlSeconds: opts.ttlSeconds,
          reason: opts.reason,
        },
      },
    ),
    201,
  );
  // the API sends dates as ISO strings
  const expiresAt = new Date(created.expiresAt);
  const credentials: SignInCredentials = {
    username: created.credentials.username,
    token: created.credentials.token,
    expiresAt: new Date(created.credentials.expiresAt),
  };

  let listener: AccessListener;
  try {
    listener = await startAccessListener({
      apiUrl: session.apiUrl,
      environment: session.environment,
      token: session.token,
      sessionId: created.id,
      port: opts.port,
    });
  } catch (error) {
    await revoke(api, params, created.id);
    throw error;
  }

  return {
    id: created.id,
    expiresAt,
    listener,
    credentials,
    close: async () => {
      await listener.stop();
      await revoke(api, params, created.id);
    },
  };
}
