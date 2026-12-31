import type { Command } from "commander";
import { CliError, EXIT } from "../errors";
import {
  BUILD_SIZES,
  type BuildSize,
  type MachineTier,
  WORKLOAD_CONNECTIONS,
  WORKLOAD_TYPES,
  type WorkloadConnections,
  type WorkloadType,
} from "../constants/apiValues";
import { LISTED_NAMES_LIMIT } from "../constants/inputs";
import { expectStatus, type Api, type ApiResult } from "../api/client";
import type { operations } from "../api/schema.gen";
import { info } from "../output/print";
import { isNetworkError } from "../api/isNetworkError";
import { serverMessage } from "../api/serverMessage";
import {
  type CommandOptions,
  collect,
  mergeBody,
  optionalInt,
} from "./common.helpers";
import type { ApiRequestBody, ApiResponseBody } from "../api/types";
import { BUILD_NOT_DEPLOYED_MESSAGES } from "../constants/labels";
import { listAll } from "../api/listAll";
import type { StampTarget, WorkloadTarget } from "../inputs/targets";
import { MACHINE_TIER_FLAG_HELP } from "../constants/machines";
import { NO_CANARY } from "../constants/canaries";
import {
  WORKLOAD_DEFAULTS,
  WORKLOAD_DEFINITION_DEFAULTS,
  WORKLOAD_ENVIRONMENT_DEFAULTS,
  WORKLOAD_SIZE_DEFAULTS,
} from "../constants/workloads";

/** seconds in each unit a duration may use */
const UNIT_SECONDS: Record<string, number> = { s: 1, m: 60, h: 3600 };

/**
 * A duration such as 30s, 10m, 2h or 1h30m, in whole seconds. A bare number is seconds.
 */
export function parseDuration(value: string, flag: string): number {
  const text = value.trim();
  if (/^\d+$/.test(text)) {
    const seconds = Number(text);
    if (seconds > 0) return seconds;
  }
  const parts = [...text.matchAll(/(\d+)([smh])/g)];
  const covered = parts.map((part) => part[0]).join("");
  const seconds = parts.reduce(
    (total, [, amount, unit]) => total + Number(amount) * UNIT_SECONDS[unit],
    0,
  );
  if (covered !== text || seconds < 1) {
    throw new CliError(
      `${flag} must be a duration such as 30s, 10m, 2h or 1h30m.`,
      EXIT.usage,
    );
  }
  return seconds;
}

/** --build-size's value: one of the build sizes */
export function parseBuildSize(value: string): BuildSize {
  const size = BUILD_SIZES.find((candidate) => candidate === value.trim());
  if (!size) {
    throw new CliError(
      `--build-size must be one of ${BUILD_SIZES.join(", ")}.`,
      EXIT.usage,
    );
  }
  return size;
}

/** --build-size's help: the sizes, smallest first */
export const BUILD_SIZE_HELP = `how much memory its builds get, from its next build: ${BUILD_SIZES.join(", ")}`;

/** one page of a build's or deployment's log, as the API returns it */
export interface PipelineLogPage {
  entries: Array<{ content: string }>;
  cursor: string | null;
  complete: boolean;
}

/** the log stream broke (the API or the connection kept failing) while the run itself goes on */
export class LogStreamLostError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "LogStreamLostError";
  }
}

/** failed reads in a row a follow survives */
const MAX_FAILURES = 5;
/** the wait after the first failed read, doubled after each */
const FIRST_RETRY_MS = 1_000;
/** the longest wait after a failed read */
const MAX_RETRY_MS = 8_000;
/** the least time between reads that brought nothing new, should the server stop waiting on them */
const MIN_EMPTY_PAGE_MS = 1_000;
/** how long one read may take: the server holds it up to about 20 s waiting for lines */
const READ_TIMEOUT_MS = 45_000;

/** resolves after the given time */
const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * prints a build's or deployment's log as it is written, until the run completes. Each read waits on the server
 * for new lines and the next starts after the cursor. A read that times out, loses its connection or gets a 5xx
 * is retried with backoff; after several in a row it gives up with LogStreamLostError, though the run continues
 * on the platform. Any other answer is final and thrown by `fail`. With `stopWhenCaughtUp` it prints what is written
 * so far and stops at the first read that brings nothing. Returns whether the log is complete
 */
export async function followPipelineLog(
  readPage: (
    after: string | undefined,
    signal: AbortSignal,
  ) => Promise<ApiResult>,
  write: (content: string) => void,
  options: {
    /** turns a final non-200 answer into the error to throw */
    fail: (result: ApiResult) => Error;
    wait?: (ms: number) => Promise<void>;
    /** stop once a read brings nothing new, instead of waiting for the run to complete */
    stopWhenCaughtUp?: boolean;
  },
): Promise<boolean> {
  const wait = options.wait ?? sleep;
  let after: string | undefined;
  let failures = 0;
  for (;;) {
    let result: ApiResult | undefined;
    let lost: Error | undefined;
    try {
      result = await readPage(after, AbortSignal.timeout(READ_TIMEOUT_MS));
    } catch (error) {
      if (!isNetworkError(error)) throw error;
      lost = error as Error;
    }
    if (result === undefined || result.response.status >= 500) {
      failures += 1;
      if (failures >= MAX_FAILURES) {
        throw new LogStreamLostError(
          result === undefined
            ? `the connection kept failing (${lost?.message})`
            : `the API kept answering ${result.response.status}`,
        );
      }
      await wait(Math.min(FIRST_RETRY_MS * 2 ** (failures - 1), MAX_RETRY_MS));
      continue;
    }
    if (result.response.status !== 200) throw options.fail(result);
    failures = 0;
    const page = result.data as PipelineLogPage;
    for (const entry of page.entries) {
      write(entry.content);
    }
    if (page.cursor) after = page.cursor;
    if (page.complete) return true;
    if (page.entries.length === 0) {
      if (options.stopWhenCaughtUp) return false;
      await wait(MIN_EMPTY_PAGE_MS);
    }
  }
}

/** where a followed log goes: stdout for people, stderr under --json so stdout stays one JSON document */
const logWriter = (opts: CommandOptions) => (content: string) =>
  (opts.json ? process.stderr : process.stdout).write(content);

/** a final answer to a log read, as the error expectStatus gives other routes */
const logReadFailure = ({ error, response }: ApiResult) =>
  new CliError(
    `The platform API refused to read the log: ${serverMessage(error) ?? `status ${response.status}`}`,
    response.status === 404 ? EXIT.notFound : EXIT.failure,
  );

/**
 * follows a run's log; a lost stream is reported as that, not as the run failing, since the run goes on. With
 * `stopWhenCaughtUp` it prints what is written so far instead. Returns whether the log is complete
 */
export async function follow(
  readPage: Parameters<typeof followPipelineLog>[0],
  opts: CommandOptions,
  checkCommand: string,
  stopWhenCaughtUp = false,
): Promise<boolean> {
  try {
    return await followPipelineLog(readPage, logWriter(opts), {
      fail: logReadFailure,
      stopWhenCaughtUp,
    });
  } catch (error) {
    if (!(error instanceof LogStreamLostError)) throw error;
    throw new CliError(
      `Lost the log stream (${error.message}); it goes on on the platform. Check it with \`${checkCommand}\`.`,
      EXIT.failure,
    );
  }
}

/**
 * a "Missing" row for `workloads info` when secrets the workload receives have no value (a copy of a stamp leaves
 * them so), which blocks its deploys and restarts until they are set; none otherwise
 */
export function missingVariablesRows(
  names: readonly string[],
): [string, string][] {
  if (names.length === 0) return [];
  return [
    [
      "Missing",
      `${names.join(", ")}: secrets with no value; it is not deployed or restarted until each is set (\`singlegate env set NAME --secret\`)`,
    ],
  ];
}

/** one of a workload's builds, as the API lists it */
export type WorkloadBuild = ApiResponseBody<
  "listWorkloadBuilds",
  200
>["data"][number];

/** what createWorkloadDeployment takes */
type DeployBody = ApiRequestBody<"createWorkloadDeployment">;

/** a build with something to release: succeeded, with an image or a frontend's files */
const releasable = (build: WorkloadBuild) =>
  build.status === "succeeded" && Boolean(build.frontendBundle ?? build.image);

/**
 * the build to deploy: the one numbered `buildNumber` (the API releases it only when it is of the workload's branch or
 * a tag; another branch's build is a check), else the newest that succeeded with something to release from the
 * workload's branch. Builds come newest first, as the API lists them
 */
export function pickBuild(
  builds: WorkloadBuild[],
  choice: { buildNumber?: number; branch: string },
): WorkloadBuild {
  const { buildNumber, branch } = choice;
  if (buildNumber !== undefined) {
    const build = builds.find(
      (candidate) => candidate.buildNumber === buildNumber,
    );
    if (!build) {
      throw new CliError(`There is no build #${buildNumber}.`, EXIT.notFound);
    }
    if (!releasable(build)) {
      throw new CliError(
        `Build #${buildNumber} is ${build.status} and has nothing to deploy.`,
        EXIT.usage,
      );
    }
    return build;
  }
  const newest = builds.find(
    (build) => build.ref === branch && releasable(build),
  );
  if (!newest) {
    throw new CliError(
      `The workload has no succeeded build of ${branch} to deploy. Run \`singlegate workloads build\` first, or pick one with --build.`,
      EXIT.notFound,
    );
  }
  return newest;
}

/**
 * what createWorkloadDeployment releases from a build: a frontend's files when it has them (a server-mode
 * frontend's build has an image too, which a frontend is refused), else its image. `skipCanary` releases to all
 * traffic at once instead of following the workload's canary policy
 */
export function deployBody(
  build: WorkloadBuild,
  skipCanary: boolean,
): DeployBody {
  // canaryPolicy is written in each literal, so the contract checks its name
  if (build.frontendBundle) {
    const frontendBundleId = build.frontendBundle.id;
    return skipCanary
      ? { frontendBundleId, canaryPolicy: null }
      : { frontendBundleId };
  }
  if (build.image) {
    const workloadImageId = build.image.id;
    return skipCanary
      ? { workloadImageId, canaryPolicy: null }
      : { workloadImageId };
  }
  throw new CliError(
    `Build #${build.buildNumber} has nothing to deploy.`,
    EXIT.usage,
  );
}

/** the workload's builds, newest first */
export async function listWorkloadBuilds(
  api: Api,
  params: WorkloadTarget,
): Promise<WorkloadBuild[]> {
  return listAll(
    api,
    "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/builds",
    { params: { path: params } },
  );
}

/** a build as a person reads it */
export function buildText(build: WorkloadBuild): string {
  return `build #${build.buildNumber}`;
}

/**
 * what a build's row says about its automatic deploy: deployed, waiting to deploy, retrying after a failure with why,
 * or why it was not deployed by itself. Empty when it deploys by no rule (it has not succeeded, or it is a build of
 * another branch or a pull request check), and for a build from before releases were recorded
 */
export function buildDeployNote(build: WorkloadBuild): string {
  const { release } = build;
  if (!release) return "";
  switch (release.state) {
    case "deployed":
      return "Deployed";
    case "not_deployed":
      return BUILD_NOT_DEPLOYED_MESSAGES[release.notDeployedReason];
    case "pending": {
      // its release task says where it stands: failing or blocked with why, otherwise about to deploy
      const task = release.tasks.at(0);
      if (!task || task.state === "pending") return "Waiting to deploy";
      const outcome =
        task.state === "failing" ? "Deploy failed, retrying" : "Deploy waiting";
      return task.error ? `${outcome}: ${task.error}` : outcome;
    }
  }
}

/** a static frontend, served from the edge: it runs no server and no replicas. Read from a body, so checked */
function isStaticFrontend(workload: {
  workloadType?: unknown;
  renderMode?: unknown;
}): boolean {
  return (
    workload.workloadType === "frontend" && workload.renderMode === "static"
  );
}

/**
 * the machine tier a workload created from flags starts with: none for a static frontend, which runs on no machines,
 * and the default tier for every other workload. --machine-tier or the file's machineTier replaces it (the
 * API refuses one the workload cannot take). The workload is read from a body, so its fields are checked rather than
 * trusted
 */
export function workloadMachineTier(
  workload: { workloadType?: unknown; renderMode?: unknown },
  defaultTier: MachineTier,
): MachineTier | null {
  return isStaticFrontend(workload) ? null : defaultTier;
}

/** how a workload is released, as a create or an update gives it: its branch, automatic deploy and build triggers */
export type WorkloadSourceInput = Pick<
  ApiRequestBody<"createWorkload">,
  "branch" | "autoDeploy" | "buildTriggers"
>;

/** a build trigger as the API takes it */
export type BuildTriggerInput = WorkloadSourceInput["buildTriggers"][number];

/** the shape of `--trigger`, for its help and its errors */
export const TRIGGER_SPEC_FORMAT = "push, pull_request or tag:<pattern>";

/** prefix of a tag trigger's spec, before its pattern */
const TAG_TRIGGER_PREFIX = "tag:";

/** an enabled trigger from `push`, `pull_request` or `tag:<pattern>` */
export function parseTriggerSpec(spec: string): BuildTriggerInput {
  if (spec === "push" || spec === "pull_request") {
    return { event: spec, enabled: true };
  }
  if (spec.startsWith(TAG_TRIGGER_PREFIX)) {
    const tagPattern = spec.slice(TAG_TRIGGER_PREFIX.length);
    if (tagPattern) return { event: "tag", tagPattern, enabled: true };
  }
  throw new CliError(
    `${spec} is not a build trigger: use ${TRIGGER_SPEC_FORMAT}.`,
    EXIT.usage,
  );
}

/** the source flags of `workloads create` and `update`; --no-auto-deploy and --no-trigger set false */
export interface WorkloadSourceFlags {
  branch?: string;
  autoDeploy?: boolean;
  trigger?: string[] | false;
}

/** what the source flags given change: --no-trigger is no triggers */
export function workloadSourceChanges(
  flags: WorkloadSourceFlags,
): Partial<WorkloadSourceInput> {
  return {
    branch: flags.branch,
    autoDeploy: flags.autoDeploy,
    buildTriggers:
      flags.trigger === false ? [] : flags.trigger?.map(parseTriggerSpec),
  };
}

/** the flags of the workload's size and machines */
export const sizeOptions = (command: Command) =>
  command
    .option("--replicas <n>", "replicas to run")
    .option(
      "--cpu <thousandths>",
      "CPU per replica, in thousandths: 250 is 0.25 CPU",
    )
    .option("--memory <mb>", "memory per replica, in MB: 512 is 0.5 GB")
    .option("--machine-tier <tier>", MACHINE_TIER_FLAG_HELP);

/** the flags of how the workload is released */
export const sourceOptions = (command: Command) =>
  command
    .option(
      "--branch <name>",
      "the branch its push and pull_request triggers build",
    )
    .option(
      "--auto-deploy",
      "deploy each successful build of its branch or tag (refused in a protected environment)",
    )
    .option(
      "--no-auto-deploy",
      "a person deploys each build: `singlegate workloads deploy`",
    )
    .option(
      "--trigger <spec>",
      `a build trigger: ${TRIGGER_SPEC_FORMAT} (repeatable; replaces the list)`,
      collect,
    )
    .option("--no-trigger", "build on no git event");

/** what of a stamp's environment decides a new workload's branch and automatic deploy, as the project's stamps list it */
export interface NewWorkloadEnvironment {
  /** deploys are manual there, so a new workload's automatic deploy starts off */
  protected: boolean;
  /** the branch offered to a new workload there; null when it suggests none */
  suggestedBranch: string | null;
}

/** what the CLI fills in for a new workload in a stamp and sends (newWorkloadDefaults) */
export interface WorkloadDefaults {
  buildTimeoutMinutes: number;
  buildConcurrencyLimit: number;
  buildSize: BuildSize;
  size: {
    cpuRequest: number;
    memoryRequest: number;
    replicas: number;
    machineTier: MachineTier;
  };
  /** the branch it follows: the environment's suggestedBranch; null when it suggests none, and the person gives one */
  branch: string | null;
  /** its automatic deploy and triggers, by its type */
  sourceByWorkloadType: Record<
    WorkloadType,
    Pick<WorkloadSourceInput, "autoDeploy" | "buildTriggers">
  >;
  /** its definition, by its type: the same in every stamp */
  definitionByWorkloadType: typeof WORKLOAD_DEFINITION_DEFAULTS;
}

/**
 * what the CLI fills in for a new workload in a stamp, from the stamp's environment, and sends: the build settings,
 * size, the branch the environment suggests and, by type, the automatic deploy, triggers and definition (each the
 * platform's default, held in constants/workloads). Automatic deploy starts off in a protected environment and where
 * it suggests no branch, which the person then gives. The API requires each value and fills none in
 */
export function newWorkloadDefaults(
  environment: NewWorkloadEnvironment,
): WorkloadDefaults {
  const autoDeployAllowed =
    !environment.protected && environment.suggestedBranch !== null;
  const source = (workloadType: WorkloadType) => {
    const defaults = WORKLOAD_ENVIRONMENT_DEFAULTS[workloadType];
    return {
      autoDeploy: autoDeployAllowed && defaults.autoDeploy,
      buildTriggers: defaults.buildTriggers.map((trigger) => ({ ...trigger })),
    };
  };
  return {
    ...WORKLOAD_DEFAULTS,
    size: { ...WORKLOAD_SIZE_DEFAULTS },
    branch: environment.suggestedBranch,
    sourceByWorkloadType: {
      service: source("service"),
      worker: source("worker"),
      cron: source("cron"),
      frontend: source("frontend"),
    },
    definitionByWorkloadType: WORKLOAD_DEFINITION_DEFAULTS,
  };
}

/** what a new workload of one type in the stamp starts from, as newWorkloadDefaults gives it */
export interface WorkloadTypeDefaults {
  /** where it builds from and how, how it receives its variables, and its type's own settings */
  definition: WorkloadDefaults["definitionByWorkloadType"][WorkloadType];
  /** its branch (left out where the stamp's environment suggests none, so --branch or --file gives it), and the
   * automatic deploy and build triggers of its type */
  source: Omit<WorkloadSourceInput, "branch"> & { branch?: string };
}

/**
 * the defaults of a new workload of the given type in the stamp: its type's definition, and how it is released (the
 * stamp's branch, with the automatic deploy and build triggers of its type, off where the environment is protected
 * or suggests no branch). A workload always follows a branch: where the environment suggests none, it is left for
 * --branch or --file to give, and the API refuses a create without one. A new workload's type comes from --type or its --file, so it is checked here, before the
 * settings are picked
 */
export function workloadTypeDefaults(
  defaults: WorkloadDefaults,
  workloadType: unknown,
): WorkloadTypeDefaults {
  const known = WORKLOAD_TYPES.find(
    (type: WorkloadType) => type === workloadType,
  );
  if (!known) {
    throw new CliError(
      `Give the workload's type with --type or as workloadType in --file (${WORKLOAD_TYPES.join(", ")}): its defaults depend on it.`,
      EXIT.usage,
    );
  }
  const { autoDeploy, buildTriggers } = defaults.sourceByWorkloadType[known];
  return {
    definition: defaults.definitionByWorkloadType[known],
    source: {
      ...(defaults.branch === null ? {} : { branch: defaults.branch }),
      autoDeploy,
      buildTriggers: [...buildTriggers],
    },
  };
}

/**
 * a create's body: the stamp's defaults (newWorkloadDefaults, with its type's definition and how it is released:
 * workloadTypeDefaults), then --file, then the flags that were set, each laid over the one before. From flags it
 * runs at the default size, on the default machine tier (none for a static frontend), and releases to everyone at
 * once (a canary policy is given in --file). A static frontend gets no default port, which only a server takes.
 * The API requires every value and fills none in, so the CLI sends the defaults for whatever the caller left out.
 */
export function workloadCreateBody(
  defaults: WorkloadDefaults,
  file: string | undefined,
  flags: Record<string, unknown>,
  typeDefaults: WorkloadTypeDefaults,
): Record<string, unknown> {
  const {
    size,
    branch: _branch,
    sourceByWorkloadType: _sourceByType,
    definitionByWorkloadType: _definitionByType,
    ...definition
  } = defaults;
  // the workload as the file and flags define it, which says whether it runs on machines
  const given = mergeBody(file, flags);
  // what it is, with its type's defaults: a frontend is static unless the file or a flag says otherwise
  const defined: Record<string, unknown> = {
    ...typeDefaults.definition,
    ...given,
  };
  // the frontend's default port is a server-rendered one's: a static frontend runs no server, and the API refuses a
  // port on it. A port the file or a flag gives is still sent
  const { port: _defaultPort, ...withoutPort }: Record<string, unknown> =
    typeDefaults.definition;
  const typeDefinition = isStaticFrontend(defined)
    ? withoutPort
    : typeDefaults.definition;
  return {
    ...definition,
    ...typeDefinition,
    ...size,
    machineTier: workloadMachineTier(defined, size.machineTier),
    ...NO_CANARY,
    ...typeDefaults.source,
    ...given,
  };
}

/** the prefix of a --connect entry that names one of the stamp's databases */
const CONNECT_DATABASE_PREFIX = "database:";

/** the prefix of a --connect entry that names one of the stamp's key-value stores */
const CONNECT_KV_STORE_PREFIX = "kv:";

/** --connections' help: each mode */
const CONNECTIONS_HELP =
  "which of its stamp's databases and key-value stores it receives the variables of and may reach: all, none, " +
  "or specific (those --connect names)";

/** --connect's help */
const CONNECT_HELP =
  `one of its stamp's databases (${CONNECT_DATABASE_PREFIX}<name>) or key-value stores ` +
  `(${CONNECT_KV_STORE_PREFIX}<name>) it connects to (repeatable; replaces the list, and means --connections specific)`;

/** what --connections and --connect gave, as commander parses them */
export interface WorkloadConnectionFlags {
  connections?: string;
  connect?: string[];
}

/** a resource a workload connects to, as the API takes and returns it */
export type ConnectedResource =
  | { resource: "database"; databaseId: string }
  | { resource: "kv_store"; kvStoreId: string };

/** one --connect entry: which kind of resource, and its name in the stamp */
interface ConnectEntry {
  resource: ConnectedResource["resource"];
  name: string;
}

/** a database or store of the stamp, as its list gives it */
interface NamedResource {
  id: string;
  name: string;
}

/** --connections and --connect, which `workloads create` and `update` take */
export const connectionOptions = (command: Command) =>
  command
    .option("--connections <mode>", CONNECTIONS_HELP)
    .option("--connect <resource>", CONNECT_HELP, collect);

/** the --connections value, or undefined when it was not given */
function parseConnections(
  value: string | undefined,
): WorkloadConnections | undefined {
  if (value === undefined) return undefined;
  const mode = WORKLOAD_CONNECTIONS.find(
    (candidate) => candidate === value.trim(),
  );
  if (!mode) {
    throw new CliError(
      `--connections must be one of ${WORKLOAD_CONNECTIONS.join(", ")}.`,
      EXIT.usage,
    );
  }
  return mode;
}

/** a --connect entry: `database:<name>` or `kv:<name>` */
function parseConnectEntry(value: string): ConnectEntry {
  const entry = value.trim();
  const kinds = [
    { prefix: CONNECT_DATABASE_PREFIX, resource: "database" as const },
    { prefix: CONNECT_KV_STORE_PREFIX, resource: "kv_store" as const },
  ];
  for (const { prefix, resource } of kinds) {
    if (entry.startsWith(prefix) && entry.length > prefix.length) {
      return { resource, name: entry.slice(prefix.length) };
    }
  }
  throw new CliError(
    `--connect ${value}: give ${CONNECT_DATABASE_PREFIX}<name> or ${CONNECT_KV_STORE_PREFIX}<name>.`,
    EXIT.usage,
  );
}

/** the id of the stamp's database or store the entry names, or an error naming what is there */
function findNamed(
  entry: ConnectEntry,
  resources: readonly NamedResource[],
  stampSlug: string,
): string {
  const found = resources.find(
    (resource) => resource.name.toLowerCase() === entry.name.toLowerCase(),
  );
  if (found) return found.id;
  const kind = entry.resource === "database" ? "database" : "key-value store";
  const names = resources.map((resource) => resource.name);
  const more = names.length - LISTED_NAMES_LIMIT;
  const shown = names.slice(0, LISTED_NAMES_LIMIT).join(", ") || "none";
  throw new CliError(
    `There is no ${kind} named ${entry.name} in ${stampSlug} (its ${kind}s: ${shown}${more > 0 ? ` and ${more} more` : ""}).`,
    EXIT.notFound,
  );
}

/**
 * the body fields --connections and --connect give: the mode, and with --connect the list of the stamp's databases
 * and stores by id, found by name among those the stamp lists. --connect means `specific`; with `all` or `none` it
 * is refused. Neither flag gives nothing, and the body keeps what --file or the defaults say
 */
export async function workloadConnectionChanges(
  api: Api,
  stamp: StampTarget,
  flags: WorkloadConnectionFlags,
): Promise<Record<string, unknown>> {
  const connections = parseConnections(flags.connections);
  if (!flags.connect?.length) {
    return connections === undefined ? {} : { connections };
  }
  if (connections !== undefined && connections !== "specific") {
    throw new CliError(
      `--connect lists what a workload connects to only with --connections specific, not ${connections}.`,
      EXIT.usage,
    );
  }
  const entries = flags.connect.map(parseConnectEntry);
  const path = {
    orgSlug: stamp.orgSlug,
    teamSlug: stamp.teamSlug,
    projectSlug: stamp.projectSlug,
    stampSlug: stamp.stampSlug,
  };
  const databases = entries.some((entry) => entry.resource === "database")
    ? await listAll(
        api,
        "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/databases",
        { params: { path } },
      )
    : [];
  const stores = entries.some((entry) => entry.resource === "kv_store")
    ? await listAll(
        api,
        "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/kv-stores",
        { params: { path } },
      )
    : [];
  const connectedResources: ConnectedResource[] = entries.map((entry) =>
    entry.resource === "database"
      ? {
          resource: "database",
          databaseId: findNamed(entry, databases, stamp.stampSlug),
        }
      : {
          resource: "kv_store",
          kvStoreId: findNamed(entry, stores, stamp.stampSlug),
        },
  );
  return { connections: "specific", connectedResources };
}

/** how a workload's connections read, for `workloads info` and the line an update prints */
const CONNECTIONS_LINES: Record<WorkloadConnections, string> = {
  all: "connects to all of its stamp's databases and key-value stores",
  none: "connects to none of its stamp's databases and key-value stores",
  specific: "connects only to the databases and key-value stores it lists",
};

/** what an update's line says of a change to its connections */
export function connectionsChangedLine(workload: {
  connections: WorkloadConnections;
  tasks: readonly { task: string }[];
}): string {
  // a scheduled job, and a workload that already had the value, are owed no restart
  const applied = workload.tasks.some(({ task }) => task === "restart_workload")
    ? "its replicas are being restarted"
    : "from its next start";
  return `it ${CONNECTIONS_LINES[workload.connections]}: ${applied}`;
}

/**
 * the resources a `specific` workload connects to, by name: each database's and store's name from the stamp's lists,
 * or its id should neither list hold it
 */
export function connectedResourceNames(
  connected: readonly ConnectedResource[],
  databases: readonly NamedResource[],
  stores: readonly NamedResource[],
): string[] {
  return connected.map((entry) => {
    if (entry.resource === "database") {
      const name = databases.find((db) => db.id === entry.databaseId)?.name;
      return `${CONNECT_DATABASE_PREFIX}${name ?? entry.databaseId}`;
    }
    const name = stores.find((store) => store.id === entry.kvStoreId)?.name;
    return `${CONNECT_KV_STORE_PREFIX}${name ?? entry.kvStoreId}`;
  });
}

/** the flags `workloads update` takes: any of the workload's own settings */
export interface WorkloadUpdateFlags
  extends WorkloadSourceFlags, WorkloadConnectionFlags {
  file?: string;
  name?: string;
  healthCheckPath?: string;
  /** already parsed by parseBuildSize */
  buildSize?: BuildSize;
  rootDirectory?: string;
  dockerfilePath?: string;
  /** the command, or false from --no-pre-deploy-command, which removes the stage */
  preDeployCommand?: string | false;
  replicas?: string;
  cpu?: string;
  memory?: string;
  machineTier?: string;
}

/**
 * the settings `workloads update` changes: its flags laid over --file, with what --connections and --connect gave
 * (workloadConnectionChanges); nothing at all is refused
 */
export function workloadUpdateBody(
  flags: WorkloadUpdateFlags,
  connectionChanges: Record<string, unknown>,
): Record<string, unknown> {
  const body = mergeBody(flags.file, {
    name: flags.name,
    healthCheckPath: flags.healthCheckPath,
    buildSize: flags.buildSize,
    rootDirectory: flags.rootDirectory,
    dockerfilePath: flags.dockerfilePath,
    // the API takes null for "no pre-deploy stage"
    preDeployCommand:
      flags.preDeployCommand === false ? null : flags.preDeployCommand,
    replicas: optionalInt(flags.replicas, "--replicas"),
    cpuRequest: optionalInt(flags.cpu, "--cpu"),
    memoryRequest: optionalInt(flags.memory, "--memory"),
    machineTier: flags.machineTier,
    ...connectionChanges,
    ...workloadSourceChanges(flags),
  });
  if (Object.keys(body).length === 0) {
    throw new CliError(
      "Nothing to change: pass a setting's flag (see --help) or --file.",
      EXIT.usage,
    );
  }
  return body;
}

/** the settings only a workload's builds read, which apply from its next build */
const BUILD_SETTINGS: readonly string[] = [
  "buildSize",
  "buildTimeoutMinutes",
  "buildConcurrencyLimit",
  "rootDirectory",
  "dockerfilePath",
];

/** the setting only a workload's deployments read, which applies from its next deployment */
const PRE_DEPLOY_SETTING = "preDeployCommand";

/** the settings that say how it is released, which apply from the next push or tag */
const SOURCE_SETTINGS: readonly string[] = [
  "branch",
  "autoDeploy",
  "buildTriggers",
];

/** the setting only people read: a rename changes nothing that runs */
const NAME_SETTING = "name";

/** the setting that moves its replicas onto other machines */
const MACHINE_TIER_SETTING = "machineTier";

/** the settings of which of its stamp's databases and stores it connects to, which apply from a restart */
const CONNECTION_SETTINGS: readonly string[] = [
  "connections",
  "connectedResources",
];

/** what an update changed of the workload's builds, from its next build */
function buildsChangedLine(
  workload: { buildSize: BuildSize },
  changed: Record<string, unknown>,
): string {
  if ("buildSize" in changed) {
    return `its builds get size ${workload.buildSize} from its next build`;
  }
  if ("rootDirectory" in changed || "dockerfilePath" in changed) {
    return "its next build reads the new paths";
  }
  if ("buildTimeoutMinutes" in changed) {
    return "its builds take the new time limit from its next build";
  }
  return "the new number of builds at once applies from its next build";
}

/** joins what an update did into one sentence: "a", "a, and b" or "a, b, and c" */
function joinEffects(effects: string[]): string {
  if (effects.length === 1) return effects[0];
  return `${effects.slice(0, -1).join(", ")}, and ${effects[effects.length - 1]}`;
}

/**
 * what an update did: the health check and size apply to running replicas now, a machine tier moves them, new
 * connections restart them, build settings apply from the next build, the pre-deploy command from the next
 * deployment, and the source from the next push or tag
 */
export function workloadUpdatedLine(
  workload: {
    name: string;
    slug: string;
    buildSize: BuildSize;
    machineTier: string | null;
    connections: WorkloadConnections;
    tasks: readonly { task: string }[];
  },
  changed: Record<string, unknown>,
): string {
  const keys = Object.keys(changed);
  const special = [
    ...BUILD_SETTINGS,
    ...SOURCE_SETTINGS,
    PRE_DEPLOY_SETTING,
    MACHINE_TIER_SETTING,
    ...CONNECTION_SETTINGS,
    NAME_SETTING,
  ];
  const effects: string[] = [];
  if (keys.includes(NAME_SETTING)) {
    effects.push(`it is now named ${workload.name}`);
  }
  if (keys.some((key) => !special.includes(key))) {
    effects.push("its replicas pick up the change now");
  }
  if (
    keys.includes(MACHINE_TIER_SETTING) &&
    workload.tasks.some(({ task }) => task === "place_workload_pods")
  ) {
    effects.push(
      `its replicas are being moved onto ${workload.machineTier} machines`,
    );
  }
  if (keys.some((key) => CONNECTION_SETTINGS.includes(key))) {
    effects.push(connectionsChangedLine(workload));
  }
  if (keys.some((key) => BUILD_SETTINGS.includes(key))) {
    effects.push(buildsChangedLine(workload, changed));
  }
  if (keys.includes(PRE_DEPLOY_SETTING)) {
    effects.push(
      changed[PRE_DEPLOY_SETTING] === null
        ? "its next deployment runs no pre-deploy command"
        : "its next deployment runs the new pre-deploy command",
    );
  }
  if (keys.some((key) => SOURCE_SETTINGS.includes(key))) {
    effects.push("it is released the new way from the next push or tag");
  }
  if (effects.length === 0) return `Updated ${workload.slug}.`;
  return `Updated ${workload.slug}; ${joinEffects(effects)}.`;
}

/** a workload's build triggers as `workloads info` shows them: push, pull_request, tag:<pattern> */
export function triggersText(
  triggers: readonly { event: string; tagPattern?: string | null }[],
): string | null {
  const text = triggers
    .map((trigger) =>
      trigger.event === "tag" ? `tag:${trigger.tagPattern}` : trigger.event,
    )
    .join(", ");
  return text || null;
}

/** one page of a workload's runtime log, as the API returns it */
export type LogPage = ApiResponseBody<"getWorkloadLogs", 200>;

/** what a read of the log may ask for: where to start, which replica and process, and whether to wait for lines */
export type LogQuery = NonNullable<
  operations["getWorkloadLogs"]["parameters"]["query"]
>;

/** failed reads in a row a follow of the runtime log survives before giving up */
const MAX_FOLLOW_FAILURES = 3;

/** how long a follow of the runtime log waits after a failed read */
const FOLLOW_RETRY_MS = 5000;

/** one read of a workload's runtime log; while following, a failed read is retried a few times before the follow gives up */
export async function readLogPage(
  api: Api,
  params: WorkloadTarget,
  query: LogQuery,
  following: boolean,
): Promise<LogPage> {
  for (let failures = 0; ; failures += 1) {
    try {
      return expectStatus(
        await api.GET(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/logs",
          { params: { path: params, query } },
        ),
        200,
      );
    } catch (error) {
      const retryable =
        following &&
        failures + 1 < MAX_FOLLOW_FAILURES &&
        !(error instanceof CliError && error.exitCode !== EXIT.failure);
      if (!retryable) throw error;
      info(`Reading the log failed (${(error as Error).message}); retrying…`);
      await sleep(FOLLOW_RETRY_MS);
    }
  }
}

/** `workloads shell`'s --ttl, when given: a whole number of seconds from 1 */
export function parseTtl(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new CliError("--ttl must be a whole number of seconds.", EXIT.usage);
  }
  return parsed;
}

/** ends a shell session on the platform; a failure is reported and does not change the exit code */
export async function revokeContainerSession(
  api: Api,
  params: WorkloadTarget,
  containerSessionId: string,
): Promise<void> {
  try {
    await api.POST(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/container-sessions/{containerSessionId}/revoke",
      { params: { path: { ...params, containerSessionId } } },
    );
  } catch (error) {
    info(`Could not close the shell session: ${(error as Error).message}`);
  }
}
