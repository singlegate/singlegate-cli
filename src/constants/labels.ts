// How the CLI words the API's values for people. Each table is keyed by the API's own type, so a value the API adds
// fails the typecheck here until it has its wording.
import type {
  BuildNotDeployedReason,
  DatabaseSize,
  MachineTier,
  ReplicaStatus,
} from "./apiValues";

/** each machine tier as the console and the CLI name it */
export const MACHINE_TIER_LABELS: Record<MachineTier, string> = {
  standard: "Standard",
  economy: "Economy",
};

/** what a replica's container is doing, as people read it */
export const REPLICA_STATUS_LABELS: Record<ReplicaStatus, string> = {
  starting: "Starting",
  running: "Running",
  restarting_after_crash: "Restarting after a crash",
  out_of_memory: "Out of memory",
  cant_pull_image: "Can't pull image",
  waiting_for_machine: "Waiting for a machine",
  stopped: "Stopped",
  unhealthy: "Unhealthy",
};

/** why a finished build was not deployed by itself, as its row says it */
export const BUILD_NOT_DEPLOYED_MESSAGES: Record<
  BuildNotDeployedReason,
  string
> = {
  protected: "Not deployed: this environment is protected",
  auto_deploy_off: "Not deployed: automatic deploy is off",
  superseded: "Not deployed: a newer build was released first",
};

/** a database size's CPUs and memory as customers read them, beside its id */
export const DATABASE_SIZE_DESCRIPTIONS: Record<DatabaseSize, string> = {
  "db-xs": "2 shared CPU, 1 GB",
  "db-s": "2 shared CPU, 2 GB",
  "db-m": "2 shared CPU, 4 GB",
  "db-l": "2 CPU, 8 GB",
  "db-xl": "4 CPU, 16 GB",
  "db-2xl": "8 CPU, 32 GB",
  "db-mem-l": "2 CPU, 16 GB",
  "db-mem-xl": "4 CPU, 32 GB",
};
