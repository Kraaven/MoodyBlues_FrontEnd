import type { AccountResponse } from '../api/types';
import { formatBytes, formatCount, formatMinutes } from '../lib/format';

export interface UsageRow {
  label: string;
  used: string;
  /** Null when the limit is 0 (unlimited). */
  limit: string | null;
  /** 0 to 1, null when unlimited. */
  fraction: number | null;
}

function row(label: string, used: number, limit: number, format: (n: number) => string): UsageRow {
  return { label, used: format(used), limit: limit > 0 ? format(limit) : null, fraction: limit > 0 ? Math.min(1, used / limit) : null };
}

/** The account's usage against the limits that count something it holds. A limit of 0 is unlimited. */
export function usageRows(account: Pick<AccountResponse, 'usage' | 'limits'>): UsageRow[] {
  const { usage: u, limits: l } = account;
  return [
    row('Storage', u.storageBytes, l.storageBytes, formatBytes),
    row('Projects', u.projects, l.maxProjects, formatCount),
    row('Recordings in progress', u.recordingSessions, l.maxConcurrentRecordings, formatCount),
    row('Recordings, last 24 h', u.sessionsToday, l.maxSessionsPerDay, formatCount),
    row('Recorded data, last 24 h', u.recordedBytesToday, l.maxRecordedBytesPerDay, formatBytes),
  ];
}

/** The limits that apply to one upload or session, as read-only facts. */
export function perItemLimits(limits: AccountResponse['limits']): { label: string; value: string }[] {
  const text = (v: number, f: (n: number) => string) => (v > 0 ? f(v) : 'Unlimited');
  return [
    { label: 'Recording length', value: text(limits.maxSessionMinutes, formatMinutes) },
    { label: 'Recording size', value: text(limits.maxSessionBytes, formatBytes) },
    { label: 'Scene upload size', value: text(limits.maxSceneUploadBytes, formatBytes) },
    { label: 'Versions per scene', value: text(limits.maxRevisionsPerScene, formatCount) },
    { label: 'Recordings are kept', value: limits.retentionDays > 0 ? `${formatCount(limits.retentionDays)} days` : 'Forever' },
  ];
}
