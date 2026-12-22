import type { WorkloadIdentityProvider } from "./apiValues";

/**
 * the variables each cloud's identity sets in the workload's containers, the ones that cloud's own SDKs and CLI
 * read; a custom identity sets the one variable it names
 */
export const WORKLOAD_IDENTITY_PRESET_VARIABLE_NAMES: Record<
  Exclude<WorkloadIdentityProvider, "custom">,
  readonly string[]
> = {
  aws: ["AWS_ROLE_ARN", "AWS_WEB_IDENTITY_TOKEN_FILE", "AWS_ROLE_SESSION_NAME"],
  gcp: ["GOOGLE_APPLICATION_CREDENTIALS"],
  azure: [
    "AZURE_CLIENT_ID",
    "AZURE_TENANT_ID",
    "AZURE_FEDERATED_TOKEN_FILE",
    "AZURE_AUTHORITY_HOST",
  ],
};
