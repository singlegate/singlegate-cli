// The API's own lists of values, by the names the CLI uses. Each is an enum of the API's OpenAPI document, generated
// into api/schema.gen.ts with its values: nothing here is typed by hand, so a list changes only by regenerating
// (`yarn generate:api`).
import {
  pathsV1OrganizationsOrgSlugEnvironmentsPostRequestBodyContentApplicationJsonDeployAccessValues,
  pathsV1OrganizationsOrgSlugRegionsPostRequestBodyContentApplicationJsonCloudProviderValues,
  pathsV1OrganizationsOrgSlugRegionsPostRequestBodyContentApplicationJsonLocationValues,
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugContributorsUserIdPutRequestBodyContentApplicationJsonRoleValues,
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugDatabasesDatabaseSlugAccessSessionsPostRequestBodyContentApplicationJsonRoleValues,
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugDatabasesDatabaseSlugGetResponses200ContentApplicationJsonEngineValues,
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugDatabasesDatabaseSlugVariableConsumersGetResponses200ContentApplicationJsonWorkloadsWorkloadTypeValues,
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugDatabasesPostRequestBodyContentApplicationJsonEngineValues,
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugDatabasesPostRequestBodyContentApplicationJsonSizeValues,
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugKvStoresKvStoreSlugAccessSessionsPostRequestBodyContentApplicationJsonRoleValues,
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugKvStoresKvStoreSlugPatchRequestBodyContentApplicationJsonMachineTierValues,
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugVolumesPostRequestBodyContentApplicationJsonBackupRetentionDaysValues,
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugWorkloadsWorkloadSlugBuildVariablesGetResponses200ContentApplicationJsonVariablesScopeValues,
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugWorkloadsWorkloadSlugBuildsGetResponses200ContentApplicationJsonDataReleaseAnyOf0OneOf2NotDeployedReasonValues,
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugWorkloadsWorkloadSlugExposurePutRequestBodyContentApplicationJsonExposureValues,
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugWorkloadsWorkloadSlugGetResponses200ContentApplicationJsonBuildTriggersEventValues,
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugWorkloadsWorkloadSlugIdentitiesGetResponses200ContentApplicationJsonProviderValues,
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugWorkloadsWorkloadSlugPatchRequestBodyContentApplicationJsonBuildSizeValues,
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugWorkloadsWorkloadSlugPatchRequestBodyContentApplicationJsonConnectionsValues,
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugWorkloadsWorkloadSlugReplicasGetResponses200ContentApplicationJsonReplicasContainersStatusValues,
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugWorkloadsWorkloadSlugRunsWorkloadRunIdGetResponses200ContentApplicationJsonStatusValues,
} from "../api/schema.gen";

/** the kinds of workload */
export const WORKLOAD_TYPES =
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugDatabasesDatabaseSlugVariableConsumersGetResponses200ContentApplicationJsonWorkloadsWorkloadTypeValues;
/** one of WORKLOAD_TYPES */
export type WorkloadType = (typeof WORKLOAD_TYPES)[number];

/** who reaches a service: the internet, or only the workloads of its project */
export const WORKLOAD_EXPOSURES =
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugWorkloadsWorkloadSlugExposurePutRequestBodyContentApplicationJsonExposureValues;

/** the git events a workload's build triggers answer */
export const WORKLOAD_BUILD_TRIGGER_EVENTS =
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugWorkloadsWorkloadSlugGetResponses200ContentApplicationJsonBuildTriggersEventValues;
/** one of WORKLOAD_BUILD_TRIGGER_EVENTS */
export type WorkloadBuildTriggerEvent =
  (typeof WORKLOAD_BUILD_TRIGGER_EVENTS)[number];

/** the machines a workload's or a store's replicas run on */
export const MACHINE_TIERS =
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugKvStoresKvStoreSlugPatchRequestBodyContentApplicationJsonMachineTierValues;
/** one of MACHINE_TIERS */
export type MachineTier = (typeof MACHINE_TIERS)[number];

/** how much its builds get, per workload */
export const BUILD_SIZES =
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugWorkloadsWorkloadSlugPatchRequestBodyContentApplicationJsonBuildSizeValues;
/** one of BUILD_SIZES */
export type BuildSize = (typeof BUILD_SIZES)[number];

/** which of its stamp's databases and key-value stores a workload connects to: all, none, or those it lists */
export const WORKLOAD_CONNECTIONS =
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugWorkloadsWorkloadSlugPatchRequestBodyContentApplicationJsonConnectionsValues;
/** one of WORKLOAD_CONNECTIONS */
export type WorkloadConnections = (typeof WORKLOAD_CONNECTIONS)[number];

/** why a finished build was not deployed by itself */
export const BUILD_NOT_DEPLOYED_REASONS =
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugWorkloadsWorkloadSlugBuildsGetResponses200ContentApplicationJsonDataReleaseAnyOf0OneOf2NotDeployedReasonValues;
/** one of BUILD_NOT_DEPLOYED_REASONS */
export type BuildNotDeployedReason =
  (typeof BUILD_NOT_DEPLOYED_REASONS)[number];

/** what a replica's container is doing */
export const REPLICA_STATUSES =
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugWorkloadsWorkloadSlugReplicasGetResponses200ContentApplicationJsonReplicasContainersStatusValues;
/** one of REPLICA_STATUSES */
export type ReplicaStatus = (typeof REPLICA_STATUSES)[number];

/** the clouds a workload identity federates with, and `custom` for any other OIDC relying party */
export const WORKLOAD_IDENTITY_PROVIDERS =
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugWorkloadsWorkloadSlugIdentitiesGetResponses200ContentApplicationJsonProviderValues;
/** one of WORKLOAD_IDENTITY_PROVIDERS */
export type WorkloadIdentityProvider =
  (typeof WORKLOAD_IDENTITY_PROVIDERS)[number];

/** the levels variables are set at, broadest first */
export const VARIABLE_LEVELS =
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugWorkloadsWorkloadSlugBuildVariablesGetResponses200ContentApplicationJsonVariablesScopeValues;

/** a member's role in a team or a project */
export const TEAM_ROLES =
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugContributorsUserIdPutRequestBodyContentApplicationJsonRoleValues;

/** who deploys in a protected environment */
export const ENVIRONMENT_DEPLOY_ACCESS =
  pathsV1OrganizationsOrgSlugEnvironmentsPostRequestBodyContentApplicationJsonDeployAccessValues;
/** one of ENVIRONMENT_DEPLOY_ACCESS */
export type EnvironmentDeployAccess =
  (typeof ENVIRONMENT_DEPLOY_ACCESS)[number];

/** the cloud providers a region can be on */
export const CLOUD_PROVIDERS =
  pathsV1OrganizationsOrgSlugRegionsPostRequestBodyContentApplicationJsonCloudProviderValues;

/** Singlegate's regions, by code */
export const PLATFORM_REGION_CODES =
  pathsV1OrganizationsOrgSlugRegionsPostRequestBodyContentApplicationJsonLocationValues;

/** the engines a new database can run */
export const DATABASE_ENGINES =
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugDatabasesPostRequestBodyContentApplicationJsonEngineValues;
/** one of DATABASE_ENGINES */
export type DatabaseEngine = (typeof DATABASE_ENGINES)[number];

/** the engines an existing database may run, those no longer offered for a new one included */
export const EXISTING_DATABASE_ENGINES =
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugDatabasesDatabaseSlugGetResponses200ContentApplicationJsonEngineValues;
/** one of EXISTING_DATABASE_ENGINES */
export type ExistingDatabaseEngine = (typeof EXISTING_DATABASE_ENGINES)[number];

/** the sizes a database comes in, smallest first */
export const DATABASE_SIZES =
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugDatabasesPostRequestBodyContentApplicationJsonSizeValues;
/** one of DATABASE_SIZES */
export type DatabaseSize = (typeof DATABASE_SIZES)[number];

/** what a brokered database session may do */
export const DATABASE_ACCESS_ROLES =
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugDatabasesDatabaseSlugAccessSessionsPostRequestBodyContentApplicationJsonRoleValues;
/** one of DATABASE_ACCESS_ROLES */
export type DatabaseAccessRole = (typeof DATABASE_ACCESS_ROLES)[number];

/** what a brokered key-value store session may do */
export const KV_STORE_ACCESS_ROLES =
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugKvStoresKvStoreSlugAccessSessionsPostRequestBodyContentApplicationJsonRoleValues;
/** one of KV_STORE_ACCESS_ROLES */
export type KvStoreAccessRole = (typeof KV_STORE_ACCESS_ROLES)[number];

/** the days a volume's daily backups can be kept */
export const VOLUME_BACKUP_RETENTION_DAYS =
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugVolumesPostRequestBodyContentApplicationJsonBackupRetentionDaysValues;
/** one of VOLUME_BACKUP_RETENTION_DAYS */
export type VolumeBackupRetentionDays =
  (typeof VOLUME_BACKUP_RETENTION_DAYS)[number];

/** what a one-off run of a workload is doing, or how it ended */
export const WORKLOAD_RUN_STATUSES =
  pathsV1OrganizationsOrgSlugTeamsTeamSlugProjectsProjectSlugStampsStampSlugWorkloadsWorkloadSlugRunsWorkloadRunIdGetResponses200ContentApplicationJsonStatusValues;
/** one of WORKLOAD_RUN_STATUSES */
export type WorkloadRunStatus = (typeof WORKLOAD_RUN_STATUSES)[number];
