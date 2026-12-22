import type { Command } from "commander";
import { readFileSync } from "node:fs";
import type { ApiRequestBody, ApiResponseBody } from "../api/types";
import { VARIABLE_LEVELS } from "../constants/apiValues";
import { expectStatus, type Api } from "../api/client";
import type { CommandInputs } from "../inputs/commandInputs";
import { fixedChoices } from "../inputs/fixedChoices";
import { defineInput } from "../inputs/input";
import {
  orgTarget,
  projectTarget,
  stampTarget,
  projectName,
  workloadName,
  workloadTarget,
} from "../inputs/targets";
import { CliError, EXIT } from "../errors";
import { withStampOptions, type CommandOptions } from "./common.helpers";
import {
  MISSING_SECRET_VALUE,
  SECRET_VALUE_WAYS,
} from "../constants/variables";

/** a version's variables as the API reads them: each secret's value is null, masked */
export type StoredVariables = ApiResponseBody<
  "getWorkloadEnvironmentVariablesVersion",
  200
>["variables"];

/** the variables a new version is saved with: values, or secrets kept unchanged from a base version */
export type WritableVariables =
  ApiRequestBody<"createWorkloadEnvironmentVariablesVersion">["variables"];

/** a read version as the next one's starting point: masked secrets are kept unchanged, never sent back empty */
export function keepStoredVariables(
  stored: StoredVariables,
): WritableVariables {
  return Object.fromEntries(
    Object.entries(stored).map(([name, field]) => [
      name,
      field.value === null
        ? {
            unchanged: true as const,
            isSecret: true,
            availableAtBuild: field.availableAtBuild,
          }
        : {
            value: field.value,
            isSecret: field.isSecret,
            availableAtBuild: field.availableAtBuild,
          },
    ]),
  );
}

/** one of the levels variables are set at, broadest first */
type VariableLevel = (typeof VARIABLE_LEVELS)[number];

/** the flags that pick where `singlegate env` reads and writes versions: --level, with --workload for the workload level */
export interface VariableScopeFlags {
  workload?: string;
  level?: string;
}

/** the level a `singlegate env` command reads or writes: always named or chosen, never assumed */
const LEVEL = defineInput({
  name: "level",
  noun: "level",
  question: "At which level?",
  needs: [],
  choices: fixedChoices(VARIABLE_LEVELS),
});

/** one version as the history lists it */
type VersionSummary = ApiResponseBody<
  "listWorkloadEnvironmentVariablesVersions",
  200
>["data"][number];

/** one version with its variables, secrets masked */
type StoredVersion = { version: number; variables: StoredVariables };

/** the version routes of one level, bound to its target, so `singlegate env` reads and writes any level the same way */
export interface VariableScope {
  /** how messages name it, e.g. "project shop", "stamp production.us-east" or "web in production.us-east" */
  label: string;
  list(limit: number): Promise<VersionSummary[]>;
  get(version: number): Promise<StoredVersion>;
  create(body: {
    variables: WritableVariables;
    baseVersion?: number;
  }): Promise<number>;
  reveal(version: number, names: string[]): Promise<Record<string, string>>;
  destroy(version: number): Promise<{ version: number }>;
}

/** a version number in a route's path parameters */
const versionParam = (version: number) => ({
  environmentVariableVersionNumber: version,
});

/** the level --level names; anything else is refused with the choices */
function parseLevel(value: string): VariableLevel {
  const level = VARIABLE_LEVELS.find((candidate) => candidate === value);
  if (!level) {
    throw new CliError(
      `--level must be one of ${VARIABLE_LEVELS.join(", ")}.`,
      EXIT.usage,
    );
  }
  return level;
}

/** the organization's own versions: every workload of the organization receives them */
async function organizationScope(
  api: Api,
  inputs: CommandInputs,
): Promise<VariableScope> {
  const params = { orgSlug: await orgTarget(inputs) };
  return {
    label: `organization ${params.orgSlug}`,
    list: async (limit) =>
      expectStatus(
        await api.GET(
          "/v1/organizations/{orgSlug}/environment-variables-versions",
          { params: { path: params, query: { limit } } },
        ),
        200,
      ).data,
    get: async (version) =>
      expectStatus(
        await api.GET(
          "/v1/organizations/{orgSlug}/environment-variables-versions/{environmentVariableVersionNumber}",
          { params: { path: { ...params, ...versionParam(version) } } },
        ),
        200,
      ),
    create: async (body) =>
      expectStatus(
        await api.POST(
          "/v1/organizations/{orgSlug}/environment-variables-versions",
          { params: { path: params }, body },
        ),
        201,
      ).version,
    reveal: async (version, names) =>
      expectStatus(
        await api.POST(
          "/v1/organizations/{orgSlug}/environment-variables-versions/{environmentVariableVersionNumber}/reveal",
          {
            params: { path: { ...params, ...versionParam(version) } },
            body: { names },
          },
        ),
        200,
      ).values,
    destroy: async (version) =>
      expectStatus(
        await api.DELETE(
          "/v1/organizations/{orgSlug}/environment-variables-versions/{environmentVariableVersionNumber}",
          { params: { path: { ...params, ...versionParam(version) } } },
        ),
        200,
      ),
  };
}

/** the versions of the project's team: every workload of the team receives them, over the organization's */
async function teamScope(
  api: Api,
  inputs: CommandInputs,
): Promise<VariableScope> {
  const { orgSlug, teamSlug } = await projectTarget(inputs);
  const params = { orgSlug, teamSlug };
  return {
    label: `team ${params.teamSlug}`,
    list: async (limit) =>
      expectStatus(
        await api.GET(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/environment-variables-versions",
          { params: { path: params, query: { limit } } },
        ),
        200,
      ).data,
    get: async (version) =>
      expectStatus(
        await api.GET(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/environment-variables-versions/{environmentVariableVersionNumber}",
          { params: { path: { ...params, ...versionParam(version) } } },
        ),
        200,
      ),
    create: async (body) =>
      expectStatus(
        await api.POST(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/environment-variables-versions",
          { params: { path: params }, body },
        ),
        201,
      ).version,
    reveal: async (version, names) =>
      expectStatus(
        await api.POST(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/environment-variables-versions/{environmentVariableVersionNumber}/reveal",
          {
            params: { path: { ...params, ...versionParam(version) } },
            body: { names },
          },
        ),
        200,
      ).values,
    destroy: async (version) =>
      expectStatus(
        await api.DELETE(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/environment-variables-versions/{environmentVariableVersionNumber}",
          { params: { path: { ...params, ...versionParam(version) } } },
        ),
        200,
      ),
  };
}

/** the project's own versions: every workload of the project receives them, over the team's */
async function projectScope(
  api: Api,
  inputs: CommandInputs,
): Promise<VariableScope> {
  const params = await projectTarget(inputs);
  return {
    label: `project ${await projectName(inputs)}`,
    list: async (limit) =>
      expectStatus(
        await api.GET(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/environment-variables-versions",
          { params: { path: params, query: { limit } } },
        ),
        200,
      ).data,
    get: async (version) =>
      expectStatus(
        await api.GET(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/environment-variables-versions/{environmentVariableVersionNumber}",
          { params: { path: { ...params, ...versionParam(version) } } },
        ),
        200,
      ),
    create: async (body) =>
      expectStatus(
        await api.POST(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/environment-variables-versions",
          { params: { path: params }, body },
        ),
        201,
      ).version,
    reveal: async (version, names) =>
      expectStatus(
        await api.POST(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/environment-variables-versions/{environmentVariableVersionNumber}/reveal",
          {
            params: { path: { ...params, ...versionParam(version) } },
            body: { names },
          },
        ),
        200,
      ).values,
    destroy: async (version) =>
      expectStatus(
        await api.DELETE(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/environment-variables-versions/{environmentVariableVersionNumber}",
          { params: { path: { ...params, ...versionParam(version) } } },
        ),
        200,
      ),
  };
}

/** the stamp's own versions: every workload of the project in the stamp receives them, over the project's */
async function stampScope(
  api: Api,
  inputs: CommandInputs,
): Promise<VariableScope> {
  const params = await stampTarget(inputs);
  return {
    label: `stamp ${params.stampSlug}`,
    list: async (limit) =>
      expectStatus(
        await api.GET(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/environment-variables-versions",
          { params: { path: params, query: { limit } } },
        ),
        200,
      ).data,
    get: async (version) =>
      expectStatus(
        await api.GET(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/environment-variables-versions/{environmentVariableVersionNumber}",
          { params: { path: { ...params, ...versionParam(version) } } },
        ),
        200,
      ),
    create: async (body) =>
      expectStatus(
        await api.POST(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/environment-variables-versions",
          { params: { path: params }, body },
        ),
        201,
      ).version,
    reveal: async (version, names) =>
      expectStatus(
        await api.POST(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/environment-variables-versions/{environmentVariableVersionNumber}/reveal",
          {
            params: { path: { ...params, ...versionParam(version) } },
            body: { names },
          },
        ),
        200,
      ).values,
    destroy: async (version) =>
      expectStatus(
        await api.DELETE(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/environment-variables-versions/{environmentVariableVersionNumber}",
          { params: { path: { ...params, ...versionParam(version) } } },
        ),
        200,
      ),
  };
}

/** the workload's own versions: the narrowest level, which wins */
async function workloadScope(
  api: Api,
  inputs: CommandInputs,
): Promise<VariableScope> {
  const params = await workloadTarget(inputs);
  return {
    label: `${await workloadName(inputs)} in ${params.stampSlug}`,
    list: async (limit) =>
      expectStatus(
        await api.GET(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/environment-variables-versions",
          { params: { path: params, query: { limit } } },
        ),
        200,
      ).data,
    get: async (version) =>
      expectStatus(
        await api.GET(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/environment-variables-versions/{environmentVariableVersionNumber}",
          { params: { path: { ...params, ...versionParam(version) } } },
        ),
        200,
      ),
    create: async (body) =>
      expectStatus(
        await api.POST(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/environment-variables-versions",
          { params: { path: params }, body },
        ),
        201,
      ).version,
    reveal: async (version, names) =>
      expectStatus(
        await api.POST(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/environment-variables-versions/{environmentVariableVersionNumber}/reveal",
          {
            params: { path: { ...params, ...versionParam(version) } },
            body: { names },
          },
        ),
        200,
      ).values,
    destroy: async (version) =>
      expectStatus(
        await api.DELETE(
          "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/environment-variables-versions/{environmentVariableVersionNumber}",
          { params: { path: { ...params, ...versionParam(version) } } },
        ),
        200,
      ),
  };
}

/**
 * where a `singlegate env` write or read applies: --level organization, team, project, stamp or workload. The stamp
 * level is --stamp's (or the linked directory's, or the project's only one); the workload level is --workload's, in
 * that stamp. No level is assumed: one not given is asked for, as is the workload of the workload level
 */
export async function resolveVariableScope(
  inputs: CommandInputs,
  flags: VariableScopeFlags,
): Promise<VariableScope> {
  const level = parseLevel((await inputs.resolve(LEVEL)).level);
  if (level !== "workload" && flags.workload !== undefined) {
    throw new CliError(
      `--level ${level} takes no --workload: its variables reach every workload under it. Use --level workload for one workload's own.`,
      EXIT.usage,
    );
  }
  const { api } = inputs;
  if (level === "workload") return workloadScope(api, inputs);
  if (level === "organization") return organizationScope(api, inputs);
  if (level === "team") return teamScope(api, inputs);
  if (level === "stamp") return stampScope(api, inputs);
  return projectScope(api, inputs);
}

/** options of a command that reads or writes one level's versions */
export type ScopeOptions = CommandOptions & VariableScopeFlags;

/** adds --level, and --workload for the workload level */
export function withScopeOptions(command: Command): Command {
  return withStampOptions(
    command
      .option(
        "--level <level>",
        `${VARIABLE_LEVELS.join(", ")}: stamp is --stamp's, workload is --workload in that stamp`,
      )
      .option("--workload <name>", "the workload, with --level workload"),
  );
}

/** the level's latest version, with its secrets masked; none before its first save */
export async function latestVersion(scope: VariableScope) {
  const [latest] = await scope.list(1);
  return latest ? scope.get(latest.version) : null;
}

/**
 * the variables the level sets itself, for read-modify-write: secrets come masked, so they are kept unchanged
 * from the version they were read from, which the save names as its base
 */
export async function currentVariables(
  scope: VariableScope,
): Promise<{ baseVersion?: number; variables: WritableVariables }> {
  const latest = await latestVersion(scope);
  if (!latest) return { variables: {} };
  return {
    baseVersion: latest.version,
    variables: keepStoredVariables(latest.variables),
  };
}

/** a variable the level does not set itself, which may come from a broader one */
export const notSetHere = (names: string[], scope: VariableScope) =>
  new CliError(
    `${names.join(", ")} ${names.length === 1 ? "is" : "are"} not set on ${scope.label} itself (\`singlegate env list --workload <name> --stamp <slug>\` shows where each value comes from).`,
    EXIT.notFound,
  );

/** KEY=value arguments; the value may contain "=". Which names are valid is the API's rule, and its refusal */
export function parseAssignments(pairs: string[]): Record<string, string> {
  const assignments: Record<string, string> = {};
  for (const pair of pairs) {
    const at = pair.indexOf("=");
    if (at <= 0) {
      throw new CliError(`"${pair}" is not KEY=value.`, EXIT.usage);
    }
    assignments[pair.slice(0, at)] = pair.slice(at + 1);
  }
  return assignments;
}

/**
 * A variable version number as typed: a whole number from 1, such as 3 or v3.
 */
export function parseVersionNumber(value: string): number {
  const match = /^v?(\d+)$/i.exec(value.trim());
  const version = match ? Number(match[1]) : 0;
  if (!Number.isSafeInteger(version) || version < 1) {
    throw new CliError(
      `A version is a whole number from 1, such as 3; got ${JSON.stringify(value)}.`,
      EXIT.usage,
    );
  }
  return version;
}

/** where `env set --secret` reads secret values from; never the command line */
export interface SecretValueSource {
  /** --from-file: the one secret's value is the file's content */
  fromFile?: string;
  /** whether stdin is a terminal: a person to prompt, rather than a value piped in */
  stdinIsTTY: boolean;
  /** stdin's whole content, for a value piped in */
  readStdin: () => string;
  /** asks for one secret's value without echoing it */
  ask: (name: string) => Promise<string>;
}

/** a value read from a file or a pipe, without the newline that ends a file or an `echo` */
function withoutFinalNewline(text: string): string {
  return text.replace(/\r?\n$/, "");
}

/** the value read once for the one secret a file or a pipe can give */
function onlyName(names: string[], where: string): string {
  if (names.length !== 1) {
    throw new CliError(
      `${where} gives one secret's value; name one variable (got ${names.length}).`,
      EXIT.usage,
    );
  }
  return names[0];
}

/** the file's content, as one secret's value */
function readSecretFile(path: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    throw new CliError(
      `Could not read ${path}: ${(error as Error).message}`,
      EXIT.usage,
    );
  }
}

/** refuses an empty value, which is never a secret worth storing */
function nonEmpty(name: string, value: string): string {
  if (value.length === 0) {
    throw new CliError(`The value of ${name} is empty.`, EXIT.usage);
  }
  return value;
}

/**
 * the secrets `env set --secret NAME…` stores, by name. Values never come from the command line, where shell
 * history and the process list keep them: a KEY=value argument is refused. One secret's value comes from
 * --from-file or from stdin when it is piped; at a terminal each name is asked for without echo
 */
export async function secretAssignments(
  names: string[],
  source: SecretValueSource,
): Promise<Record<string, string>> {
  for (const name of names) {
    if (name.includes("=")) {
      throw new CliError(
        `A secret's value is never taken on the command line, where shell history and the process list keep it. Pass the name only (${name.slice(0, name.indexOf("="))}). ${SECRET_VALUE_WAYS}`,
        EXIT.usage,
      );
    }
    if (name === "") {
      throw new CliError("A secret needs a name.", EXIT.usage);
    }
  }
  if (source.fromFile !== undefined) {
    const name = onlyName(names, "--from-file");
    const value = withoutFinalNewline(readSecretFile(source.fromFile));
    return { [name]: nonEmpty(name, value) };
  }
  if (!source.stdinIsTTY) {
    const name = onlyName(names, "stdin");
    return { [name]: nonEmpty(name, withoutFinalNewline(source.readStdin())) };
  }
  const assignments: Record<string, string> = {};
  for (const name of names) {
    assignments[name] = nonEmpty(name, await source.ask(name));
  }
  return assignments;
}

/** where an effective variable's value comes from */
export type VariableSource = ApiResponseBody<
  "listEffectiveVariables",
  200
>["variables"][number]["source"];

/** a source as `env list` shows it: its level, and which database or store it is */
export function sourceText(source: VariableSource): string {
  if (source.resource) {
    return `${source.level} ${source.resource.name}`;
  }
  return source.level;
}

/**
 * a value as `env list` shows it: a secret is masked, one with no value (a copy of a stamp leaves secret values
 * missing) says so, and a value of a level the caller may not read is hidden
 */
export function valueText(variable: {
  isSecret: boolean;
  missing: boolean;
  value: string | null;
}): string {
  if (variable.missing) {
    return MISSING_SECRET_VALUE;
  }
  if (variable.isSecret) {
    return "(secret)";
  }
  // the API returns no organization or team value to a caller who may not read that level's variables
  return variable.value === null ? "(hidden)" : variable.value;
}
