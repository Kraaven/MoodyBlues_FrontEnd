import { describe, expect, it } from 'vitest';
import { retentionNote } from './retention';

const NOW = Date.parse('2026-12-06T12:00:00Z');
const day = (n: number) => new Date(NOW + n * 86_400_000).toISOString();

describe('retentionNote', () => {
  it('a pinned session reads Kept, even with a stale date', () => {
    expect(retentionNote({ pinned: true, deleteAfterUtc: null }, NOW)).toEqual({ kind: 'kept', text: 'Kept' });
    expect(retentionNote({ pinned: true, deleteAfterUtc: day(3) }, NOW)).toEqual({ kind: 'kept', text: 'Kept' });
  });

  it('an unpinned session with a date reads Deleted on <date>', () => {
    const note = retentionNote({ pinned: false, deleteAfterUtc: day(40) }, NOW);
    expect(note).toMatchObject({ kind: 'deletes', soon: false });
    expect(note?.text).toMatch(/^Deleted on /);
  });

  it('flags a deletion within a week as soon', () => {
    expect(retentionNote({ pinned: false, deleteAfterUtc: day(6) }, NOW)).toMatchObject({ soon: true });
    expect(retentionNote({ pinned: false, deleteAfterUtc: day(8) }, NOW)).toMatchObject({ soon: false });
  });

  it('says nothing when retention is off or the session is unfinished', () => {
    expect(retentionNote({ pinned: false, deleteAfterUtc: null }, NOW)).toBeNull();
    expect(retentionNote({ pinned: false, deleteAfterUtc: 'garbage' }, NOW)).toBeNull();
  });
});
