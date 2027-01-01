// What the CLI fills in for a new workload and sends, as the console does. The API requires every value and fills
// none in, so these are the platform's own defaults (WORKLOAD_DEFAULTS, WORKLOAD_SIZE_DEFAULTS,
// WORKLOAD_DEFINITION_DEFAULTS and WORKLOAD_ENVIRONMENT_DEFAULTS in the platform's shared constants), held here.
import type {
  BuildSize,
  MachineTier,
  WorkloadBuildTriggerEvent,
  WorkloadConnections,
  WorkloadType,
} from "./apiValues";

/** how much memory a new workload's builds get, unless --build-size says otherwise */
export const DEFAULT_BUILD_SIZE = "medium" satisfies BuildSize;

/** the build settings of a new workload */
export const WORKLOAD_DEFAULTS = {
  /** a build's time limit, in minutes */
  buildTimeoutMinutes: 60,
  /** how many of the workload's builds run at once */
  buildConcurrencyLimit: 1,
  buildSize: DEFAULT_BUILD_SIZE,
} as const;

/** the size and machine tier of a new workload; a static frontend runs on no machines (null) */
export const WORKLOAD_SIZE_DEFAULTS = {
  /** CPU per replica, in thousandths of a CPU */
  cpuRequest: 100,
  /** memory per replica, in MB */
  memoryRequest: 256,
  /** replicas; a static frontend runs none whatever it says */
  replicas: 1,
  machineTier: "economy" satisfies MachineTier,
} as const;

/** the port a new service, or a server-rendered frontend, listens on */
const DEFAULT_WORKLOAD_PORT = 3000;

/** what a new service, worker or scheduled job connects to: every database and key-value store of its stamp */
export const DEFAULT_WORKLOAD_CONNECTIONS = "all" satisfies WorkloadConnections;

/**
 * what a new frontend connects to: none. A server-rendered one serves the public and attaches what it needs; a
 * static one runs no replicas and is always none
 */
export const DEFAULT_FRONTEND_CONNECTIONS =
  "none" satisfies WorkloadConnections;

/** what every new workload built from a Dockerfile starts with, whatever its type */
const DOCKERFILE_DEFINITION_DEFAULTS = {
  /** build from the repository's root */
  rootDirectory: ".",
  buildType: "dockerfile",
  dockerfilePath: "Dockerfile",
  /** variables as process environment; "file" is for images without /bin/sh */
  runtimeEnvDelivery: "environment",
  /** the pre-deploy command's time limit, in seconds */
  preDeployTimeoutSeconds: 1800,
  connections: DEFAULT_WORKLOAD_CONNECTIONS,
  /** no readiness check until one is given */
  healthCheckPath: null,
} as const;

/** a new workload's definition, by its type */
export const WORKLOAD_DEFINITION_DEFAULTS = {
  service: {
    ...DOCKERFILE_DEFINITION_DEFAULTS,
    serviceProtocol: "http",
    exposure: "public",
    port: DEFAULT_WORKLOAD_PORT,
  },
  worker: DOCKERFILE_DEFINITION_DEFAULTS,
  cron: {
    ...DOCKERFILE_DEFINITION_DEFAULTS,
    /** every hour, on the hour */
    cronSchedule: "0 * * * *",
    cronTimezone: "UTC",
  },
  frontend: {
    rootDirectory: ".",
    /** a frontend is built by its framework, detected by nixpacks */
    buildType: "nixpacks",
    runtimeEnvDelivery: "environment",
    preDeployTimeoutSeconds: 1800,
    connections: DEFAULT_FRONTEND_CONNECTIONS,
    healthCheckPath: null,
    renderMode: "static",
    /** the port a server-rendered frontend listens on; a static one has none */
    port: DEFAULT_WORKLOAD_PORT,
    /** a static site serves index.html for paths it has no file for (client-side routing) */
    spaFallback: true,
    edgeProvider: "cloudflare",
    pagesVaryByHostname: false,
  },
} as const;

/**
 * a new workload's automatic deploy and build triggers in an unprotected environment, by its type. A frontend builds
 * pull requests too, each served as a preview; for the other types a pull request build is only a check, so it
 * starts off
 */
export const WORKLOAD_ENVIRONMENT_DEFAULTS = {
  service: {
    autoDeploy: true,
    buildTriggers: [{ event: "push", enabled: true }],
  },
  worker: {
    autoDeploy: true,
    buildTriggers: [{ event: "push", enabled: true }],
  },
  cron: { autoDeploy: true, buildTriggers: [{ event: "push", enabled: true }] },
  frontend: {
    autoDeploy: true,
    buildTriggers: [
      { event: "push", enabled: true },
      { event: "pull_request", enabled: true },
    ],
  },
} as const satisfies Record<
  WorkloadType,
  {
    autoDeploy: boolean;
    buildTriggers: readonly {
      event: WorkloadBuildTriggerEvent;
      enabled: boolean;
    }[];
  }
>;
