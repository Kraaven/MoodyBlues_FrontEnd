import { create } from 'zustand';

/** Where the demo's clock is. The scene writes it every frame it draws; the landing page's timeline reads it. */
export const demoClock = { time: 42.36, duration: 154.8 };

interface DemoPlaybackState {
  playing: boolean;
  /** True while a timeline is on screen: pressing play then works even when the visitor asked for less motion. */
  controlled: boolean;
  setPlaying: (playing: boolean) => void;
  setControlled: (controlled: boolean) => void;
}

export const useDemoPlayback = create<DemoPlaybackState>((set) => ({
  playing: true,
  controlled: false,
  setPlaying: (playing) => set({ playing }),
  setControlled: (controlled) => set({ controlled }),
}));

type TimeListener = (time: number) => void;
const listeners = new Set<TimeListener>();
let replace: (() => void) | null = null;

/** Calls `listener` whenever the clock moves, with the new time. Returns the unsubscribe. */
export function subscribeDemoTime(listener: TimeListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The scene's own "put everything where the clock says, and redraw". Registered by DemoScene while it is mounted. */
export function registerDemoPlacer(placer: (() => void) | null): void {
  replace = placer;
}

/** Called by the scene after it advanced the clock. */
export function announceDemoTime(): void {
  for (const listener of listeners) listener(demoClock.time);
}

/** Moves the clock; the capsule, its trail and the shadows follow even while paused. */
export function seekDemo(time: number): void {
  demoClock.time = clampTime(time, demoClock.duration);
  replace?.();
  announceDemoTime();
}

export function clampTime(time: number, duration: number): number {
  return Math.min(Math.max(0, time), Math.max(0, duration));
}

/** The playhead's place along the rail, 0 to 1. */
export function timeToFraction(time: number, duration: number): number {
  return duration > 0 ? clampTime(time, duration) / duration : 0;
}

export function fractionToTime(fraction: number, duration: number): number {
  return Math.min(1, Math.max(0, fraction)) * Math.max(0, duration);
}

/** What the keyboard does to the playhead: arrows step a second (five with Shift), Home and End jump. Null for any other key. */
export function keyToTime(key: string, shift: boolean, time: number, duration: number): number | null {
  const step = shift ? 5 : 1;
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return clampTime(time - step, duration);
    case 'ArrowRight':
    case 'ArrowUp':
      return clampTime(time + step, duration);
    case 'Home':
      return 0;
    case 'End':
      return duration;
    default:
      return null;
  }
}
