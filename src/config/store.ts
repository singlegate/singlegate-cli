import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  PLATFORM_ENVIRONMENTS,
  type PlatformEnvironment,
} from "../constants/environments";

/** settings kept between runs; nothing secret */
interface CliConfig {
  /**
   * per environment, the organization used when no flag or linked directory names one: slugs differ between
   * environments, so one environment's never names another's
   */
  defaultOrgs: Partial<Record<PlatformEnvironment, string>>;
}

/**
 * the signed-in session: a platform API token for one environment. Its API is the environment's own; a file
 * from an older CLI, which recorded an API URL instead, names no environment and is never used.
 */
export interface Credentials {
  environment: PlatformEnvironment;
  token: string;
}

/** the CLI's directory under the user's config directory */
const CONFIG_DIR_NAME = "singlegate";

function configDir(): string {
  const base = process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(base, CONFIG_DIR_NAME);
}

const configPath = () => join(configDir(), "config.json");
const credentialsPath = () => join(configDir(), "credentials.json");

function readJson<T>(path: string): T | undefined {
  if (!existsSync(path)) return undefined;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return undefined;
  }
}

/** writes a file readable only by the current user */
function writePrivateJson(path: string, value: unknown): void {
  mkdirSync(configDir(), { recursive: true, mode: 0o700 });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  chmodSync(path, 0o600);
}

/** the settings this CLI knows; anything else in the file (an older CLI's apiUrl or defaultOrg) is dropped on the next write */
function readConfig(): CliConfig {
  const raw = readJson<Record<string, unknown>>(configPath());
  const stored = raw?.defaultOrgs;
  const defaultOrgs: CliConfig["defaultOrgs"] = {};
  for (const environment of PLATFORM_ENVIRONMENTS) {
    const slug =
      typeof stored === "object" && stored !== null
        ? (stored as Record<string, unknown>)[environment]
        : undefined;
    if (typeof slug === "string") defaultOrgs[environment] = slug;
  }
  return { defaultOrgs };
}

/** the environment's default organization, from `singlegate orgs switch` there */
export function readDefaultOrg(
  environment: PlatformEnvironment,
): string | undefined {
  return readConfig().defaultOrgs[environment];
}

/** makes the organization the environment's default; the other environments' stay */
export function storeDefaultOrg(
  environment: PlatformEnvironment,
  slug: string,
): void {
  const config = readConfig();
  writePrivateJson(configPath(), {
    defaultOrgs: { ...config.defaultOrgs, [environment]: slug },
  });
}

/** the stored sign-in, or undefined when there is none or it names no known environment (an older CLI's) */
export function readStoredCredentials(): Credentials | undefined {
  const raw = readJson<Record<string, unknown>>(credentialsPath());
  const environment = PLATFORM_ENVIRONMENTS.find(
    (name) => name === raw?.environment,
  );
  if (!environment || typeof raw?.token !== "string") return undefined;
  return { environment, token: raw.token };
}

/** whether a sign-in file exists, whatever it records: logout removes one this CLI cannot use too */
export function hasStoredCredentialsFile(): boolean {
  return existsSync(credentialsPath());
}

/** saves the sign-in, readable by this user only */
export function storeCredentials(credentials: Credentials): void {
  writePrivateJson(credentialsPath(), credentials);
}

/** removes the stored sign-in, if there is one */
export function clearCredentials(): void {
  rmSync(credentialsPath(), { force: true });
}
