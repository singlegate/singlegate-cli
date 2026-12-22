/** the request header that names a write, so the API does it once however often it is sent */
export const IDEMPOTENCY_KEY_HEADER = "Idempotency-Key";

/** the response header the API sets to "true" on an answer replayed from an earlier request with the same key */
export const IDEMPOTENT_REPLAYED_HEADER = "Idempotent-Replayed";

/** what every API token starts with, which tells a token from a signed-in session */
export const API_TOKEN_PREFIX = "cpt_";

/** the client id the CLI signs in with (the device sign-in), which the API knows it by */
export const PLATFORM_CLI_CLIENT_ID = "platform-cli";

/** where the API serves its OpenAPI document, to anyone */
export const OPENAPI_DOCUMENT_PATH = "/v1/openapi.json";
