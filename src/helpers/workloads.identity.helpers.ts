import type { Command } from "commander";
import type { ApiRequestBody, ApiResponseBody } from "../api/types";
import {
  WORKLOAD_IDENTITY_PROVIDERS,
  type WorkloadIdentityProvider,
} from "../constants/apiValues";
import { WORKLOAD_IDENTITY_PRESET_VARIABLE_NAMES } from "../constants/identityVariableNames";
import { CliError, EXIT } from "../errors";
import type { CommandOptions } from "./common.helpers";
import { expectStatus, type Api } from "../api/client";
import type { WorkloadRef } from "../inputs/context";
import { projectParams } from "../inputs/projectParams";
import type { WorkloadTarget } from "../inputs/targets";

/** what createWorkloadIdentity takes */
export type CreateIdentityBody = ApiRequestBody<"createWorkloadIdentity">;

/** the flags `singlegate workloads identity add` and `setup` take, by provider */
export interface IdentityFlags {
  name?: string;
  roleArn?: string;
  gcpProvider?: string;
  serviceAccount?: string;
  tenantId?: string;
  clientId?: string;
  audience?: string;
  tokenVariable?: string;
  /** custom: builds get the token too, a pull request's included */
  build?: boolean;
}

/** a provider argument, refused when it is not one the platform has */
export function parseIdentityProvider(value: string): WorkloadIdentityProvider {
  if (!(WORKLOAD_IDENTITY_PROVIDERS as readonly string[]).includes(value)) {
    throw new CliError(
      `Unknown provider "${value}". Use one of: ${WORKLOAD_IDENTITY_PROVIDERS.join(", ")}.`,
      EXIT.usage,
    );
  }
  return value as WorkloadIdentityProvider;
}

function required(value: string | undefined, flag: string, provider: string) {
  if (!value?.trim()) {
    throw new CliError(`A ${provider} identity needs ${flag}.`, EXIT.usage);
  }
  return value.trim();
}

/** --build is for custom identities; others get no build flag from the CLI */
function refuseBuildFlags(flags: IdentityFlags, provider: string) {
  if (flags.build) {
    throw new CliError(
      `--build is for custom identities, not ${provider}.`,
      EXIT.usage,
    );
  }
}

/** the request that adds an identity for a provider, from its flags; the server checks the values */
export function toCreateIdentityBody(
  provider: WorkloadIdentityProvider,
  flags: IdentityFlags,
): CreateIdentityBody {
  const name = flags.name?.trim() || undefined;
  if (provider !== "custom") refuseBuildFlags(flags, provider);
  switch (provider) {
    case "aws":
      // the CLI takes no registries for an AWS identity's builds, so it adds it for pods only
      return {
        provider,
        name,
        config: { roleArn: required(flags.roleArn, "--role-arn", "aws") },
        availableAtBuild: false,
      };
    case "gcp":
      return {
        provider,
        name,
        config: {
          workloadIdentityProvider: required(
            flags.gcpProvider,
            "--gcp-provider",
            "gcp",
          ),
          serviceAccountEmail: flags.serviceAccount?.trim() || null,
        },
      };
    case "azure":
      return {
        provider,
        name,
        config: {
          tenantId: required(flags.tenantId, "--tenant-id", "azure"),
          clientId: required(flags.clientId, "--client-id", "azure"),
        },
      };
    case "custom":
      return {
        provider,
        name: required(flags.name, "--name", "custom"),
        audience: required(flags.audience, "--audience", "custom"),
        // without --token-variable the API names the variable
        config: { tokenPathVariable: flags.tokenVariable?.trim() },
        availableAtBuild: Boolean(flags.build),
      };
  }
}

/** whether any flag carrying a provider's settings was given */
function hasProviderFlags(flags: IdentityFlags): boolean {
  return [
    flags.roleArn,
    flags.gcpProvider,
    flags.serviceAccount,
    flags.tenantId,
    flags.clientId,
    flags.audience,
    flags.tokenVariable,
  ].some((value) => value !== undefined);
}

/** what `workloads identity setup` prints the steps for: one of the workload's identities, or a provider */
export type SetupTarget =
  | { kind: "identity"; name: string }
  | { kind: "provider"; provider: WorkloadIdentityProvider };

/**
 * what `singlegate workloads identity setup <target>` prints the steps for: a provider when the target is one and its settings
 * are given as flags (or no identity has that name), otherwise the workload's identity of that name
 */
export function resolveSetupTarget(
  target: string,
  identityNames: string[],
  flags: IdentityFlags,
): SetupTarget {
  const isProvider = (
    WORKLOAD_IDENTITY_PROVIDERS as readonly string[]
  ).includes(target);
  if (
    isProvider &&
    (hasProviderFlags(flags) || !identityNames.includes(target))
  ) {
    return { kind: "provider", provider: target as WorkloadIdentityProvider };
  }
  if (identityNames.includes(target)) {
    return { kind: "identity", name: target };
  }
  throw new CliError(
    `"${target}" is neither an identity of this workload nor a provider (${WORKLOAD_IDENTITY_PROVIDERS.join(", ")}).`,
    EXIT.notFound,
  );
}

/** what `workloads identity add` and `setup` take: the workload's options and an identity's settings */
export type IdentityOptions = CommandOptions & IdentityFlags;

/** adds the flags that carry an identity's settings */
export function withIdentityFlags(command: Command): Command {
  return command
    .option("--name <name>", "the identity's name (default: the provider)")
    .option("--role-arn <arn>", "aws: the IAM role to assume")
    .option(
      "--gcp-provider <name>",
      "gcp: projects/<number>/locations/global/workloadIdentityPools/<pool>/providers/<provider>",
    )
    .option(
      "--service-account <email>",
      "gcp: a service account to impersonate (default: none)",
    )
    .option("--tenant-id <id>", "azure: the directory (tenant) id")
    .option("--client-id <id>", "azure: the application (client) id")
    .option(
      "--audience <audience>",
      "custom: the audience your relying party expects",
    )
    .option(
      "--token-variable <name>",
      "custom: the variable naming the token file (default: the API's name for it)",
    );
}

/** adds the flag that gives a custom identity to builds */
export function withBuildFlags(command: Command): Command {
  return command.option(
    "--build",
    "custom: builds get the token too, a pull request's included",
  );
}

/** the values an identity's resolver receives: the workload it belongs to */
type WorkloadValues = Parameters<typeof projectParams>[0] & {
  stamp: string;
  workload: WorkloadRef;
};

/** the workload's identities */
export async function workloadIdentities(api: Api, values: WorkloadValues) {
  return expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/identities",
      {
        params: {
          path: {
            ...projectParams(values),
            stampSlug: values.stamp,
            workloadSlug: values.workload.slug,
          },
        },
      },
    ),
    200,
  );
}

/** the issuer and subject a cloud's trust names for the workload */
export async function getIssuer(api: Api, params: WorkloadTarget) {
  return expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/identity",
      { params: { path: params } },
    ),
    200,
  );
}

/** the identities of the workload a command acts on */
export async function listIdentities(api: Api, params: WorkloadTarget) {
  return expectStatus(
    await api.GET(
      "/v1/organizations/{orgSlug}/teams/{teamSlug}/projects/{projectSlug}/stamps/{stampSlug}/workloads/{workloadSlug}/identities",
      { params: { path: params } },
    ),
    200,
  );
}

/** one of a workload's identities, as the API lists it */
type WorkloadIdentity = ApiResponseBody<"listWorkloadIdentities", 200>[number];

/** the variable names an identity sets, which the workload's own variables may not also set */
export function workloadIdentityVariableNames(
  identity: WorkloadIdentity,
): readonly string[] {
  if (identity.provider !== "custom") {
    return WORKLOAD_IDENTITY_PRESET_VARIABLE_NAMES[identity.provider];
  }
  if (!("tokenPathVariable" in identity.config)) {
    throw new Error(
      `The custom identity ${identity.name} names no token variable.`,
    );
  }
  return [identity.config.tokenPathVariable];
}
