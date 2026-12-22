import { randomUUID } from "node:crypto";
import { IDEMPOTENCY_KEY_HEADER } from "../constants/api";
import type { ApiResult } from "./client";
import { isNetworkError } from "./isNetworkError";
import { isRetryableResponse, RETRY_AFTER_HEADER } from "./isRetryableResponse";

/** what one attempt adds to its request: the key's header, and the signal that times the attempt out */
export interface IdempotentRequest {
  headers: Record<string, string>;
  signal: AbortSignal;
}

/** attempts one write makes before giving up on timeouts, server errors and in-flight answers */
const MAX_ATTEMPTS = 5;
/** how long one attempt may take before it counts as timed out */
const ATTEMPT_TIMEOUT_MS = 60_000;
/** the wait before the first retry, doubled after each, when the server names none */
const FIRST_BACKOFF_MS = 1_000;
const MAX_BACKOFF_MS = 8_000;
/** the longest a Retry-After is honoured */
const MAX_RETRY_AFTER_MS = 30_000;

/** a new key for one invocation's write, reused across its own retries */
export function newIdempotencyKey(): string {
  return randomUUID();
}

/**
 * how long to wait before retry `attempt` (1-based): the server's Retry-After (at most 30 s), else a doubling
 * backoff with jitter, so many clients retrying at once spread out
 */
function retryDelayMs(
  attempt: number,
  random: () => number,
  response?: Response,
): number {
  const retryAfter = Number(response?.headers.get(RETRY_AFTER_HEADER));
  if (Number.isFinite(retryAfter) && retryAfter > 0) {
    return Math.min(retryAfter * 1_000, MAX_RETRY_AFTER_MS);
  }
  const backoff = Math.min(
    FIRST_BACKOFF_MS * 2 ** (attempt - 1),
    MAX_BACKOFF_MS,
  );
  return Math.round(backoff * (0.5 + random() / 2));
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * sends a write with the Idempotency-Key and retries it with the same key when it timed out, the connection
 * failed, the server erred or the key's first request is still running, so a write that did happen is replayed
 * rather than done twice. Anything else that throws (a success whose body
 * is not JSON, a bug) is rethrown at once
 */
export async function sendIdempotent<R extends ApiResult>(
  send: (request: IdempotentRequest) => Promise<R>,
  options: {
    key: string;
    onRetry?: (reason: string) => void;
    wait?: (ms: number) => Promise<void>;
    random?: () => number;
    timeoutMs?: number;
  },
): Promise<R> {
  const wait = options.wait ?? sleep;
  const random = options.random ?? Math.random;
  for (let attempt = 1; ; attempt += 1) {
    let result: R | undefined;
    let failure: unknown;
    try {
      result = await send({
        headers: { [IDEMPOTENCY_KEY_HEADER]: options.key },
        signal: AbortSignal.timeout(options.timeoutMs ?? ATTEMPT_TIMEOUT_MS),
      });
    } catch (error) {
      if (!isNetworkError(error)) throw error;
      failure = error;
    }
    const response = result?.response;
    if (result && !isRetryableResponse(result.response)) {
      return result;
    }
    if (attempt >= MAX_ATTEMPTS) {
      if (result) return result;
      throw failure;
    }
    const reason = response
      ? `The API answered ${response.status}`
      : `The request failed (${failure instanceof Error ? failure.message : String(failure)})`;
    options.onRetry?.(
      `${reason}; retrying with Idempotency-Key ${options.key}`,
    );
    await wait(retryDelayMs(attempt, random, response));
  }
}
