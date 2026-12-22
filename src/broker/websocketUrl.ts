import type { PlatformEnvironment } from "../constants/environments";

/**
 * the WebSocket URL of an API path, for the database, KV store and shell tunnels: `wss:` on an `https:`
 * API. Plain `ws:` only for `local`, whose API is plain http on this machine; anywhere else an `http:` API is refused
 * rather than sending the token unencrypted.
 */
export function websocketUrl(opts: {
  apiUrl: string;
  path: string;
  environment: PlatformEnvironment;
}): URL {
  const url = new URL(opts.path, opts.apiUrl);
  if (url.protocol === "https:") {
    url.protocol = "wss:";
    return url;
  }
  if (url.protocol === "http:" && opts.environment === "local") {
    url.protocol = "ws:";
    return url;
  }
  throw new Error(
    `Refusing an unencrypted tunnel to ${url.origin}: only the local platform is reached over plain http.`,
  );
}
