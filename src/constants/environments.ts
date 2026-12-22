/** Singlegate's own environments: a developer's machine, staging, and production, where every customer is */
export const PLATFORM_ENVIRONMENTS = [
  "local",
  "staging",
  "production",
] as const;

/** one of PLATFORM_ENVIRONMENTS */
export type PlatformEnvironment = (typeof PLATFORM_ENVIRONMENTS)[number];

/** the API's URL in each environment; `local` is the API on a developer's machine, the one place plain http is used */
export const PLATFORM_API_URLS: Record<PlatformEnvironment, string> = {
  local: "http://localhost:3001",
  staging: "https://api.singlegate-stg.com",
  production: "https://api.singlegate.com",
};

/**
 * the console's URL in each environment. The API's sign-in links point at it, so the CLI opens a link only on this
 * origin
 */
export const PLATFORM_CONSOLE_URLS: Record<PlatformEnvironment, string> = {
  local: "http://localhost:3000",
  staging: "https://console.singlegate-stg.com",
  production: "https://console.singlegate.com",
};
