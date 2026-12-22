import { createServer, type AddressInfo, type Socket } from "node:net";
import type { Duplex } from "node:stream";
import WebSocket, { createWebSocketStream } from "ws";
import type { PlatformEnvironment } from "../constants/environments";
import { info } from "../output/print";
import { websocketUrl } from "./websocketUrl";

const LOOPBACK_HOST = "127.0.0.1";

export interface AccessStreamOptions {
  apiUrl: string;
  /** the session's environment: only local's tunnels may be unencrypted */
  environment: PlatformEnvironment;
  token: string;
  sessionId: string;
}

/** one WebSocket stream to the session's database; handshake failures surface as stream errors */
function openAccessStream(opts: AccessStreamOptions): Duplex {
  const url = websocketUrl({
    apiUrl: opts.apiUrl,
    path: `/v1/access-sessions/${encodeURIComponent(opts.sessionId)}/streams`,
    environment: opts.environment,
  });
  const socket = new WebSocket(url, {
    headers: { authorization: `Bearer ${opts.token}` },
    perMessageDeflate: false,
  });
  return createWebSocketStream(socket);
}

export interface AccessListener {
  port: number;
  stop(): Promise<void>;
}

/**
 * Listens on 127.0.0.1 and relays every TCP connection through its own stream to the session's
 * database. Port 0 picks a free port; the chosen one is returned.
 */
export async function startAccessListener(
  opts: AccessStreamOptions & { port: number },
): Promise<AccessListener> {
  const clients = new Set<Socket>();

  const server = createServer((client) => {
    clients.add(client);
    const upstream = openAccessStream(opts);
    const teardown = () => {
      clients.delete(client);
      client.destroy();
      upstream.destroy();
    };
    client.on("error", teardown);
    client.on("close", teardown);
    upstream.on("error", (error) => {
      info(`Connection through the platform failed: ${error.message}`);
      teardown();
    });
    upstream.on("close", teardown);
    client.pipe(upstream);
    upstream.pipe(client);
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", (error: NodeJS.ErrnoException) =>
      reject(
        error.code === "EADDRINUSE"
          ? new Error(
              `Local port ${opts.port} is already in use; pass another --port.`,
            )
          : error,
      ),
    );
    server.listen(opts.port, LOOPBACK_HOST, () => resolve());
  });

  return {
    port: (server.address() as AddressInfo).port,
    stop: () =>
      new Promise<void>((resolve) => {
        for (const client of clients) client.destroy();
        clients.clear();
        server.close(() => resolve());
      }),
  };
}
