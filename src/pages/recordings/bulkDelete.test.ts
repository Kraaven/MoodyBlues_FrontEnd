import { describe, expect, it } from 'vitest';
import type { ProjectSessionItem } from '../../api/types';
import { busyCount, chunkIds, describeBulkDelete, skippedReason } from './bulkDelete';

describe('describeBulkDelete', () => {
  it('reports a clean delete', () => {
    const out = describeBulkDelete({ deleted: ['a', 'b'], skipped: [] });
    expect(out.message).toBe('Deleted 2 recordings.');
    expect(out.partial).toBe(false);
    expect(out.remaining).toEqual([]);
  });

  it('lists what was skipped, with a reason each, and keeps live ones selected', () => {
    const out = describeBulkDelete({
      deleted: ['aaaaaa11'],
      skipped: [
        { id: 'bbbbbb22', reason: 'recordingOrCompiling' },
        { id: 'cccccc33', reason: 'notFound' },
      ],
    });
    expect(out.message).toBe('Deleted 1 recording. 2 skipped.');
    expect(out.partial).toBe(true);
    expect(out.skipped).toEqual([
      { id: 'bbbbbb22', handle: '#bbbbbb', reason: 'still recording or being built' },
      { id: 'cccccc33', handle: '#cccccc', reason: 'already gone' },
    ]);
    expect(out.remaining).toEqual(['bbbbbb22']);
  });

  it('says so when nothing was deleted', () => {
    expect(describeBulkDelete({ deleted: [], skipped: [{ id: 'x', reason: 'recordingOrCompiling' }] }).message).toBe('Nothing was deleted. 1 recording was skipped.');
  });

  it('does not fail on a reason it does not know', () => {
    expect(skippedReason('somethingNew')).toBe('could not be deleted');
  });
});

describe('selection helpers', () => {
  it('chunks at the server limit', () => {
    const ids = Array.from({ length: 450 }, (_, i) => String(i));
    expect(chunkIds(ids).map((c) => c.length)).toEqual([200, 200, 50]);
    expect(chunkIds([])).toEqual([]);
  });

  it('counts the chosen rows that are live', () => {
    const item = (id: string, status: ProjectSessionItem['status']) => ({ id, status }) as ProjectSessionItem;
    const items = [item('a', 'Recording'), item('b', 'Ready'), item('c', 'Compiling'), item('d', 'Recording')];
    expect(busyCount(items, new Set(['a', 'b', 'c']))).toBe(2);
  });
});
