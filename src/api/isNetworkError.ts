/** error codes of a connection that failed or broke, from Node's sockets and its fetch (undici) */
const NETWORK_ERROR_CODES = [
  "ECONNRESET",
  "ECONNREFUSED",
  "ECONNABORTED",
  "ETIMEDOUT",
  "EPIPE",
  "EAI_AGAIN",
  "ENOTFOUND",
  "UND_ERR_SOCKET",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
];

/**
 * whether a request failed in transit (timed out, or its connection failed or broke), so it may have reached the
 * server or not; a response that arrived and failed validation, or any other error, is not one
 */
export function isNetworkError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === "TimeoutError" || error.name === "AbortError") return true;
  const code = (error as { code?: unknown }).code;
  const causeCode = (error.cause as { code?: unknown } | undefined)?.code;
  if (
    NETWORK_ERROR_CODES.includes(String(code)) ||
    NETWORK_ERROR_CODES.includes(String(causeCode))
  ) {
    return true;
  }
  // Node's fetch reports a failed connection this way, with the reason in `cause`
  return error instanceof TypeError && error.message === "fetch failed";
}
