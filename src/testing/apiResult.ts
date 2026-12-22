import type { ApiResult } from "../api/client";

/** the statuses a response carries no body with */
const BODILESS_STATUSES = [204, 205, 304];

/**
 * an answer of the API as the client returns it, for tests: a success's body in `data`, any other answer's in
 * `error`, with the response itself
 */
export function apiResult(
  status: number,
  body?: unknown,
  headers: Record<string, string> = {},
): ApiResult {
  const response = new Response(
    BODILESS_STATUSES.includes(status) ? null : JSON.stringify(body),
    { status, headers },
  );
  return response.ok ? { data: body, response } : { error: body, response };
}
