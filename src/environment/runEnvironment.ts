import {
  PLATFORM_ENVIRONMENTS,
  type PlatformEnvironment,
} from "../constants/environments";
import {
  CUSTOMER_ENVIRONMENT,
  SINGLEGATE_ENVIRONMENT_ENV_VAR,
} from "../constants/session";
import { CliError, EXIT } from "../errors";

/**
 * whether this run was started from source (src/index.ts, which calls runsFromSource). The published package holds
 * no such entry: its bin (src/singlegate.ts) and everything else in it leave this false
 */
let fromSource = false;

/** the environment this run talks to, chosen on first use */
let chosen: PlatformEnvironment | undefined;

/**
 * marks this run as the CLI run from source, the only one that may name another environment with
 * SINGLEGATE_ENVIRONMENT. Called by the source entry (src/index.ts) before main(), and by tests
 */
export function runsFromSource(): void {
  fromSource = true;
}

/**
 * forgets the chosen environment and that the run is from source, so the next runEnvironment() chooses again as the
 * published CLI would; for tests that change SINGLEGATE_ENVIRONMENT
 */
export function forgetRunEnvironment(): void {
  chosen = undefined;
  fromSource = false;
}

/**
 * the environment this run talks to, chosen on first use: production, unless SINGLEGATE_ENVIRONMENT names another of
 * Singlegate's environments. Only the CLI run from source accepts that, for Singlegate's own developers; the
 * published CLI refuses it, so a customer's token is never sent anywhere but production's API
 */
export function runEnvironment(): PlatformEnvironment {
  if (chosen !== undefined) {
    return chosen;
  }
  const named = process.env[SINGLEGATE_ENVIRONMENT_ENV_VAR];

  if (!named) {
    chosen = CUSTOMER_ENVIRONMENT;
    return chosen;
  }
  if (!fromSource) {
    throw new CliError(
      `${SINGLEGATE_ENVIRONMENT_ENV_VAR} is set, but this is the published Singlegate CLI, which talks to production only. Unset ${SINGLEGATE_ENVIRONMENT_ENV_VAR}; Singlegate's developers run the CLI from source to reach another environment.`,
      EXIT.usage,
    );
  }
  const environment = PLATFORM_ENVIRONMENTS.find((name) => name === named);
  if (environment === undefined) {
    throw new CliError(
      `${SINGLEGATE_ENVIRONMENT_ENV_VAR} is '${named}'; it is one of ${PLATFORM_ENVIRONMENTS.join(", ")}.`,
      EXIT.usage,
    );
  }
  chosen = environment;
  return chosen;
}
