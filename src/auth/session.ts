import {
  PLATFORM_API_URLS,
  type PlatformEnvironment,
} from "../constants/environments";
import { runEnvironment } from "../environment/runEnvironment";
import { readStoredCredentials } from "../config/store";
import { CliError, EXIT } from "../errors";
import { TOKEN_ENV_VAR } from "../constants/session";

export interface Session {
  /** the environment this run talks to (its command line chose it) */
  environment: PlatformEnvironment;
  apiUrl: string;
  token: string;
  /** where the token came from, for whoami */
  source: "environment" | "login";
}

/** the API of the environment this run talks to: production's, unless SINGLEGATE_ENVIRONMENT names another */
export function currentApiUrl(): string {
  return PLATFORM_API_URLS[runEnvironment()];
}

/**
 * the signed-in session for this run's environment: TOKEN_ENV_VAR when set, otherwise the token `singlegate auth login`
 * stored for this environment. A sign-in to another environment is never used.
 */
export function requireSession(): Session {
  const environment = runEnvironment();
  const apiUrl = currentApiUrl();
  const envToken = process.env[TOKEN_ENV_VAR]?.trim();
  if (envToken) {
    return { environment, apiUrl, token: envToken, source: "environment" };
  }

  const stored = readStoredCredentials();
  if (stored?.environment !== environment) {
    throw new CliError(
      `Not signed in to the ${environment} platform. Run \`singlegate auth login\` for it.`,
      EXIT.notSignedIn,
    );
  }
  return { environment, apiUrl, token: stored.token, source: "login" };
}
