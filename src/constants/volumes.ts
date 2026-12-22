import type { VolumeBackupRetentionDays } from "./apiValues";

/**
 * the days of daily backups the CLI fills in for a new volume when neither --backup-retention-days nor --file gives
 * any, as the console offers. The API requires the value and stores what it is given: this is the CLI's own offer
 */
export const VOLUME_DEFAULT_BACKUP_RETENTION_DAYS: VolumeBackupRetentionDays = 7;
