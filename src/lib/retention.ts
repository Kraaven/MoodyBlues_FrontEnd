interface Retention {
  pinned: boolean;
  deleteAfterUtc: string | null;
}

export type RetentionNote = { kind: 'kept'; text: 'Kept' } | { kind: 'deletes'; text: string; soon: boolean };

const SOON_MS = 7 * 86_400_000;

/**
 * What to say about a session's lifetime in a list. A pinned session reads "Kept". An unpinned one
 * the server will delete reads "Deleted on <date>" (a week or less ahead is `soon`, drawn as a warning).
 * No note when retention is off or the session is not finished (the server sends no date then).
 */
export function retentionNote(session: Retention, now: number = Date.now()): RetentionNote | null {
  if (session.pinned) return { kind: 'kept', text: 'Kept' };
  if (!session.deleteAfterUtc) return null;
  const at = Date.parse(session.deleteAfterUtc);
  if (Number.isNaN(at)) return null;
  const date = new Date(at).toLocaleDateString(undefined, { dateStyle: 'medium' });
  return { kind: 'deletes', text: `Deleted on ${date}`, soon: at - now <= SOON_MS };
}
