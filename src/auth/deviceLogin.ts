import { spawn } from "node:child_process";
import { PLATFORM_CLI_CLIENT_ID } from "../constants/api";
import { CliError, EXIT } from "../errors";
import { browserCommand } from "./browserCommand";

const DEVICE_GRANT_TYPE = "urn:ietf:params:oauth:grant-type:device_code";
/** RFC 8628: a slow_down answer adds this many seconds to the polling interval */
const SLOW_DOWN_STEP_SECONDS = 5;
/** the status of a poll the API's rate limiter refused; the CLI waits as told and polls again */
const TOO_MANY_REQUESTS = 429;
/** the headers a refusal names its wait in, in seconds: the standard one, then Better Auth's */
const RETRY_AFTER_HEADERS = ["retry-after", "x-retry-after"];

export interface DeviceCode {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  verificationUriComplete: string;
  expiresInSeconds: number;
  intervalSeconds: number;
}

export interface DeviceLoginDeps {
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
}

const defaultDeps: DeviceLoginDeps = {
  fetch: (input, init) => fetch(input, init),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now(),
};

async function postJson(
  deps: DeviceLoginDeps,
  url: string,
  body: Record<string, string>,
): Promise<{
  status: number;
  headers: Headers;
  body: Record<string, unknown>;
}> {
  const response = await deps.fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const parsed = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return { status: response.status, headers: response.headers, body: parsed };
}

/** how long a rate-limited poll was told to wait, in milliseconds; none when no header names a number of seconds */
function retryAfterMs(headers: Headers): number | undefined {
  for (const name of RETRY_AFTER_HEADERS) {
    const seconds = Number(headers.get(name));
    if (headers.has(name) && Number.isFinite(seconds) && seconds >= 0) {
      return seconds * 1000;
    }
  }
  return undefined;
}

/** starts a sign-in: the code the person approves in the dashboard */
export async function requestDeviceCode(
  apiUrl: string,
  deps: DeviceLoginDeps = defaultDeps,
): Promise<DeviceCode> {
  const { status, body } = await postJson(
    deps,
    `${apiUrl}/v1/auth/device/code`,
    {
      client_id: PLATFORM_CLI_CLIENT_ID,
    },
  );
  if (status !== 200) {
    throw new CliError(
      `Could not start signing in (${status}): ${String(body.error_description ?? body.message ?? "unknown error")}`,
    );
  }
  return {
    deviceCode: String(body.device_code),
    userCode: String(body.user_code),
    verificationUri: String(body.verification_uri),
    verificationUriComplete: String(body.verification_uri_complete),
    expiresInSeconds: Number(body.expires_in),
    intervalSeconds: Number(body.interval) || 5,
  };
}

/**
 * Polls until the person approves or denies the code, or it expires (RFC 8628 §3.4). Returns the
 * platform API token.
 */
export async function waitForApproval(
  apiUrl: string,
  code: DeviceCode,
  deps: DeviceLoginDeps = defaultDeps,
): Promise<string> {
  const deadline = deps.now() + code.expiresInSeconds * 1000;
  let intervalSeconds = code.intervalSeconds;

  while (deps.now() < deadline) {
    await deps.sleep(intervalSeconds * 1000);
    const { status, headers, body } = await postJson(
      deps,
      `${apiUrl}/v1/auth/device/token`,
      {
        grant_type: DEVICE_GRANT_TYPE,
        device_code: code.deviceCode,
        client_id: PLATFORM_CLI_CLIENT_ID,
      },
    );
    if (status === 200 && typeof body.access_token === "string") {
      return body.access_token;
    }
    // refused for polling too often: wait as told, on top of the interval, until the code expires
    if (status === TOO_MANY_REQUESTS) {
      const waitMs = retryAfterMs(headers);
      if (waitMs !== undefined) await deps.sleep(waitMs);
      continue;
    }
    switch (body.error) {
      case "authorization_pending":
        continue;
      case "slow_down":
        intervalSeconds += SLOW_DOWN_STEP_SECONDS;
        continue;
      case "access_denied":
        throw new CliError(
          "Sign-in was denied in the browser.",
          EXIT.notSignedIn,
        );
      case "expired_token":
        throw new CliError(
          "The sign-in code expired. Run `singlegate auth login` again.",
          EXIT.notSignedIn,
        );
      default:
        throw new CliError(
          `Signing in failed: ${String(body.error_description ?? body.error ?? status)}`,
          EXIT.notSignedIn,
        );
    }
  }
  throw new CliError(
    "The sign-in code expired. Run `singlegate auth login` again.",
    EXIT.notSignedIn,
  );
}

/** opens a link checkConsoleLink accepted in the default browser, with no shell (browserCommand); best effort */
export function openInBrowser(url: URL): void {
  const { command, args } = browserCommand(process.platform, url);
  try {
    const child = spawn(command, args, { stdio: "ignore", detached: true });
    child.on("error", () => undefined);
    child.unref();
  } catch {
    // no browser available; the printed link is enough
  }
}
