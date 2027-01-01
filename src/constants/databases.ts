import type { MachineTier } from "./apiValues";

/**
 * what the CLI fills in for a new database and sends, as the console does, where neither --file nor a flag gives
 * it: no variable prefix (DATABASE_URL and so on), the smallest storage, machines that are never reclaimed, a week
 * of backups, and deletion protection on. The API requires each value and fills none in
 */
export const DATABASE_DEFAULTS = {
  envPrefix: "",
  allocatedStorageGiB: 20,
  machineTier: "standard" satisfies MachineTier,
  backupRetentionDays: 7,
  deletionProtection: true,
} as const;
