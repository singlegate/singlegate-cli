/** what a new workload built from a Dockerfile starts with in the tests' stamp */
const DOCKERFILE_DEFINITION = {
  rootDirectory: ".",
  buildType: "dockerfile",
  dockerfilePath: "Dockerfile",
  runtimeEnvDelivery: "environment",
  preDeployTimeoutSeconds: 1800,
} as const;

/**
 * a workload-defaults answer's `definitionByWorkloadType`, for tests: each type's definition as the API's defaults
 * route returns it. The CLI holds no such values of its own; it sends what the route gives
 */
export const WORKLOAD_DEFINITION_DEFAULTS = {
  service: {
    ...DOCKERFILE_DEFINITION,
    serviceProtocol: "http",
    exposure: "public",
    port: 3000,
  },
  worker: DOCKERFILE_DEFINITION,
  cron: {
    ...DOCKERFILE_DEFINITION,
    cronSchedule: "0 * * * *",
    cronTimezone: "UTC",
  },
  frontend: {
    rootDirectory: ".",
    buildType: "nixpacks",
    runtimeEnvDelivery: "environment",
    preDeployTimeoutSeconds: 1800,
    renderMode: "static",
    port: 3000,
    spaFallback: true,
    edgeProvider: "cloudflare",
    edgeRuntime: "none",
    pagesVaryByHostname: false,
  },
} as const;
