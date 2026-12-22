import createClient from "openapi-fetch";
import type { Session } from "../auth/session";
import { CliError, EXIT } from "../errors";
import { isRetryableResponse } from "./isRetryableResponse";
import type { paths } from "./schema.gen";
import { serverMessage } from "./serverMessage";

/**
 * the API client: `api.GET("/v1/…", { params: { path, query }, body })`, typed by the API's OpenAPI document
 * (schema.gen.ts). Dates arrive as the ISO strings the API sends
 */
export function createApi(session: Pick<Session, "apiUrl" | "token">) {
  return createClient<paths>({
    baseUrl: session.apiUrl,
    headers: { authorization: `Bearer ${session.token}` },
  });
}

export type Api = ReturnType<typeof createApi>;

/**
 * what a call to the API returns: the body of a success in `data`, the body of any other answer in `error`, and the
 * response itself for its status and headers
 */
export interface ApiResult {
  data?: unknown;
  error?: unknown;
  response: Response;
}

/** the body of a result's success; undefined for a route that answers with none (a 204) */
type SuccessBody<R extends ApiResult> = [
  Exclude<R["data"], undefined>,
] extends [never]
  ? undefined
  : Exclude<R["data"], undefined>;

const STATUS_EXIT: Record<number, number> = {
  401: EXIT.notSignedIn,
  403: EXIT.forbidden,
  404: EXIT.notFound,
};

/**
 * The body of a response with the expected status; any other status becomes a CliError whose exit
 * code follows it (401 not signed in, 403 forbidden, 404 not found).
 */
export function expectStatus<R extends ApiResult>(
  result: R,
  status: number,
): SuccessBody<R> {
  const { response } = result;
  if (response.status === status) {
    return result.data as SuccessBody<R>;
  }
  if (response.status === 401) {
    throw new CliError(
      "Your session has expired or was revoked. Run `singlegate auth login`.",
      EXIT.notSignedIn,
    );
  }
  const body = response.ok ? result.data : result.error;
  const detail = serverMessage(body) ?? `status ${response.status}`;
  throw new CliError(
    `The platform API refused the request: ${detail}`,
    STATUS_EXIT[response.status] ?? EXIT.failure,
    { retryable: isRetryableResponse(response) },
  );
}
