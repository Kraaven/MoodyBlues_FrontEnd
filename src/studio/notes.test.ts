import { describe, expect, it } from 'vitest';
import type { SharedNote } from '../api/types';
import { formatNoteTime, noteMarkers, noteProblem, noteSummary, useNoteDraft } from './notes';

const note = (id: string, timeSec: number, text = 'x'): SharedNote => ({ id, timeSec, text, createdAtUtc: '2026-12-06T00:00:00Z' });

describe('noteMarkers', () => {
  it('places each note as a fraction of the recording, in time order', () => {
    const markers = noteMarkers([note('b', 75), note('a', 15)], 150);
    expect(markers.map((m) => m.id)).toEqual(['a', 'b']);
    expect(markers.map((m) => m.fraction)).toEqual([0.1, 0.5]);
  });

  it('pins a note outside the recording to its edge', () => {
    const markers = noteMarkers([note('late', 400), note('early', -3)], 100);
    expect(markers.find((m) => m.id === 'late')).toMatchObject({ fraction: 1, time: 100 });
    expect(markers.find((m) => m.id === 'early')).toMatchObject({ fraction: 0, time: 0 });
  });

  it('has no markers on a recording without length', () => {
    expect(noteMarkers([note('a', 1)], 0)).toEqual([]);
  });

  it('does not reorder the input', () => {
    const input = [note('b', 5), note('a', 1)];
    noteMarkers(input, 10);
    expect(input.map((n) => n.id)).toEqual(['b', 'a']);
  });
});

describe('note text and time', () => {
  it('formats the time like the playhead', () => {
    expect(formatNoteTime(12.345)).toBe('00:12.34');
    expect(formatNoteTime(-4)).toBe('00:00.00');
  });

  it('summarises to one line', () => {
    expect(noteSummary('first line\nsecond')).toBe('first line');
    expect(noteSummary('a'.repeat(200), 10)).toBe(`${'a'.repeat(9)}…`);
  });

  it('refuses empty and overlong notes', () => {
    expect(noteProblem('   ')).not.toBeNull();
    expect(noteProblem('a'.repeat(2001))).not.toBeNull();
    expect(noteProblem('fine')).toBeNull();
  });
});

describe('note draft', () => {
  it('remembers the moment and lets it be asked for again', () => {
    useNoteDraft.getState().start(12.5);
    const first = useNoteDraft.getState().nonce;
    useNoteDraft.getState().start(12.5);
    expect(useNoteDraft.getState()).toMatchObject({ time: 12.5 });
    expect(useNoteDraft.getState().nonce).toBe(first + 1);
    useNoteDraft.getState().clear();
    expect(useNoteDraft.getState().time).toBeNull();
  });
});
