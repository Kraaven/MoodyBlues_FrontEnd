/** A backup older than this (the nightly one plus slack) is overdue. */
export const BACKUP_STALE_HOURS = 26;

export interface BackupHealth {
  /** True when there is no known backup, or the last one is older than 26 hours. */
  stale: boolean;
  text: string;
}

/** Whether the last backup is recent enough, and how to say so. */
export function backupHealth(lastBackupUtc: string | null, now: number = Date.now()): BackupHealth {
  if (lastBackupUtc === null) return { stale: true, text: 'No backup recorded' };
  const ageMs = now - Date.parse(lastBackupUtc);
  if (Number.isNaN(ageMs)) return { stale: true, text: 'No backup recorded' };
  return { stale: ageMs > BACKUP_STALE_HOURS * 3_600_000, text: '' };
}
