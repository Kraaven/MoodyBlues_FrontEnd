import { create } from 'zustand';
import type { SharedNote } from '../api/types';
import { formatPlayhead } from '../lib/format';

export const NOTE_MAX_LENGTH = 2000;

/** The playhead as a note's time: `00:12.34`. */
export function formatNoteTime(seconds: number): string {
  return formatPlayhead(Math.max(0, seconds), 2);
}

export interface NoteMarker {
  id: string;
  time: number;
  /** Where on the rail, 0 to 1. */
  fraction: number;
  text: string;
}

/** Where each note sits on a rail of `total` seconds. Notes past the end are pinned to it; with no length there is nowhere to put them. */
export function noteMarkers(notes: readonly SharedNote[], total: number): NoteMarker[] {
  if (!(total > 0)) return [];
  return [...notes]
    .sort((a, b) => a.timeSec - b.timeSec)
    .map((n) => ({ id: n.id, time: Math.min(Math.max(n.timeSec, 0), total), fraction: Math.min(Math.max(n.timeSec / total, 0), 1), text: n.text }));
}

/** A note's text cut to one line for a marker's tooltip. */
export function noteSummary(text: string, max = 120): string {
  const line = text.split('\n')[0].trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

/** Why a note cannot be saved, or null when it can. */
export function noteProblem(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed.length === 0) return 'Write something first.';
  if (trimmed.length > NOTE_MAX_LENGTH) return `Notes are limited to ${NOTE_MAX_LENGTH} characters.`;
  return null;
}

/**
 * "Add a note here": the keyboard shortcut and the timeline button record the moment they were used
 * at and open the Notes window, whose composer picks the moment up. The nonce lets the same moment
 * be requested twice in a row.
 */
interface NoteDraft {
  time: number | null;
  nonce: number;
  start: (time: number) => void;
  clear: () => void;
}

export const useNoteDraft = create<NoteDraft>((set, get) => ({
  time: null,
  nonce: 0,
  start: (time) => set({ time: Math.max(0, time), nonce: get().nonce + 1 }),
  clear: () => set({ time: null }),
}));
