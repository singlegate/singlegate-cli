/** the header the API names its wait in, on an in-flight 409 */
export const RETRY_AFTER_HEADER = "retry-after";

/**
 * whether sending the same request again could succeed: a server error, or the 409 the API answers while this key's
 * first request is still running (it names a Retry-After). Other 4xx answers are final
 */
export function isRetryableResponse(response: {
  status: number;
  headers?: Headers;
}): boolean {
  if (response.status >= 500) return true;
  return (
    response.status === 409 &&
    response.headers?.has(RETRY_AFTER_HEADER) === true
  );
}
