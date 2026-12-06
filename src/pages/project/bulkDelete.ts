import type { BulkDeleteResponse, ProjectSessionItem, SessionStatus, SkippedReason } from '../../api/types';
import { plural, sessionHandle } from '../../lib/format';

/** The server accepts 1 to 200 ids per request. */
export const BULK_DELETE_MAX = 200;

const REASON: Record<SkippedReason, string> = {
  recordingOrCompiling: 'still recording or being built',
  notFound: 'already gone',
};

export function skippedReason(reason: string): string {
  return REASON[reason as SkippedReason] ?? 'could not be deleted';
}

/** A session that cannot be deleted yet. Selecting it is allowed (the server skips it), but the dialog says so up front. */
export function isBusy(status: SessionStatus): boolean {
  return status === 'Recording' || status === 'Compiling';
}

export interface BulkDeleteOutcome {
  /** One sentence for a toast. */
  message: string;
  /** True when something was left alone and the page should say why. */
  partial: boolean;
  skipped: { id: string; handle: string; reason: string }[];
  /** What is still selected: the sessions that were skipped but still exist, so the deletion can be retried once they finish. */
  remaining: string[];
}

/** What the server did, in words: the deleted count, and each skipped session with its reason. */
export function describeBulkDelete(result: BulkDeleteResponse): BulkDeleteOutcome {
  const skipped = result.skipped.map((s) => ({ id: s.id, handle: sessionHandle(s.id), reason: skippedReason(s.reason) }));
  const deleted = plural(result.deleted.length, 'recording');
  const message =
    skipped.length === 0
      ? `Deleted ${deleted}.`
      : result.deleted.length === 0
        ? `Nothing was deleted. ${plural(skipped.length, 'recording was', 'recordings were')} skipped.`
        : `Deleted ${deleted}. ${skipped.length} skipped.`;
  return {
    message,
    partial: skipped.length > 0,
    skipped,
    remaining: result.skipped.filter((s) => s.reason !== 'notFound').map((s) => s.id),
  };
}

/** Splits a selection into the requests the server accepts. */
export function chunkIds(ids: string[], size = BULK_DELETE_MAX): string[][] {
  const out: string[][] = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
}

/** How many of the chosen rows cannot be deleted right now. */
export function busyCount(items: ProjectSessionItem[], selected: ReadonlySet<string>): number {
  return items.filter((i) => selected.has(i.id) && isBusy(i.status)).length;
}
