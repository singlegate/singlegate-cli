import type { KvStoreAccessRole } from "../constants/apiValues";
import { expectStatus, type Api } from "../api/client";
import type { Session } from "../auth/session";
import type { StampTarget } from "../inputs/targets";
import { info } from "../output/print";
import { startAccessListener, type AccessListener } from "./listener";

/** the session's own user on the store, created by the cluster's access agent for as long as the session lasts */
export interface KvStoreCredentials {
  username: string;
  password: string;
}

export interface KvStoreSession {
  id: string;
  expiresAt: Date;
  listener: AccessListener;
  credentials: KvStoreCredentials;
  /** closes the listener and revokes the session, which removes its user from the store */
  close(): Promise<void>;
}

/** best effort: the session also ends on its own when it expires */
async function revoke(
  api: Api,
  params: StampTarget & { kvStoreSlug: string },
  kvStoreSessionId: string,
): Promise<void> {
  try {
    await api.POST(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/kv-stores/{kvStoreSlug}/access-sessions/{kvStoreSessionId}/revoke",
      { params: { path: { ...params, kvStoreSessionId } } },
    );
  } catch (error) {
    info(`Could not close the access session: ${(error as Error).message}`);
  }
}

/** a redis:// URL for the local listener, for clients that take one */
export function formatKvStoreUrl(
  port: number,
  credentials: KvStoreCredentials,
): string {
  return `redis://${encodeURIComponent(credentials.username)}:${encodeURIComponent(credentials.password)}@127.0.0.1:${port}`;
}

/**
 * Opens a brokered session to a KV store and a local listener for it. Its credentials work until the
 * session ends.
 */
export async function openKvStoreSession(opts: {
  api: Api;
  session: Session;
  target: StampTarget & { kvStoreSlug: string };
  role: KvStoreAccessRole;
  ttlSeconds?: number;
  reason?: string;
  port: number;
}): Promise<KvStoreSession> {
  const { api, session, target: params } = opts;

  const created = expectStatus(
    await api.POST(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/kv-stores/{kvStoreSlug}/access-sessions",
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
    // the API sends dates as ISO strings
    expiresAt: new Date(created.expiresAt),
    listener,
    credentials: {
      username: created.credentials.username,
      password: created.credentials.token,
    },
    close: async () => {
      await listener.stop();
      await revoke(api, params, created.id);
    },
  };
}
