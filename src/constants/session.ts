import type { PlatformEnvironment } from "./environments";

/** the environment variable the CLI reads an API token from, for CI and agents, instead of a `singlegate auth login` */
export const TOKEN_ENV_VAR = "SINGLEGATE_TOKEN";

/** the environment customers use: the CLI talks to its API unless SINGLEGATE_ENVIRONMENT_ENV_VAR names another */
export const CUSTOMER_ENVIRONMENT = "production" satisfies PlatformEnvironment;

/** the environment variable that names another of Singlegate's environments, for Singlegate's own developers running the CLI from source */
export const SINGLEGATE_ENVIRONMENT_ENV_VAR = "SINGLEGATE_ENVIRONMENT";

/**
 * What a session command's --ttl help says of its limits. The default and each cloud's cap are the API's: without
 * --ttl the API's default applies, and the API refuses a longer session with a message naming the cap, which the CLI
 * prints.
 */
export const SESSION_TTL_LIMITS_HELP =
  "the API's default when not given; a production cloud allows less than a staging one, and a longer session is refused with the most its cloud allows";

/**
 * The platform environments where every access session (a database, a KV store, a shell) needs a reason: the API
 * refuses one without it, so the CLI asks for it there, and refuses to go on without it when it can't ask.
 */
export const SESSION_REASON_REQUIRED_IN: readonly PlatformEnvironment[] = [
  "production",
];

/** The help of a session command's --reason option. */
export const SESSION_REASON_HELP =
  "why access is needed; kept in the session record and the audit log. Required by Singlegate (asked for when not given)";
