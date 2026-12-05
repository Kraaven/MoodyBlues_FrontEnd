import { useEffect, useState } from 'react';
import type { ReplayPlayer } from '../viewer/replay/ReplayPlayer';

/** One capture tick at the client's default 40 Hz: the frame-step size. */
export const TICK_SECONDS = 1 / 40;

export const SPEEDS = [0.25, 0.5, 1, 2, 4] as const;

type FrameListener = (time: number) => void;

/**
 * The playback clock, outside React: the viewport advances it every frame, and the
 * playhead and time readouts subscribe to it and update the DOM directly. React state only
 * changes on user actions, or through {@link usePlaybackTime} at a low rate.
 */
export class Playback {
  player: ReplayPlayer | null = null;
  duration = 0;
  time = 0;
  /** Paused until the opening intro plays it, so the clock never runs while a recording loads or the camera moves. */
  playing = false;
  /** Where the opening starts: the link's `?t=` and the share settings' start time (0 for none); see `introPlan`. */
  opening = { urlStart: 0, shareStart: 0 };
  speed = 1;
  private readonly listeners = new Set<FrameListener>();
  private readonly stateListeners = new Set<() => void>();
  private readonly seekListeners = new Set<() => void>();

  attach(player: ReplayPlayer | null): void {
    this.player = player;
    if (player) {
      this.duration = player.duration;
      player.seek(this.time);
    }
    this.emitState();
  }

  /** Called by the viewport once per rendered frame. Returns whether anything visible moved, appeared or disappeared (see `ReplayPlayer.update`). */
  advance(deltaSeconds: number): boolean {
    const player = this.player;
    if (!player) return false;
    player.playing = this.playing;
    player.speed = this.speed;
    const moved = player.update(deltaSeconds);
    this.time = player.currentTime;
    if (this.playing && !player.playing) {
      this.playing = false;
      this.emitState();
    }
    for (const listener of this.listeners) listener(this.time);
    return moved;
  }

  seek(time: number): void {
    this.time = Math.min(Math.max(time, 0), this.duration || time);
    this.player?.seek(this.time);
    for (const listener of this.listeners) listener(this.time);
    for (const listener of this.seekListeners) listener();
  }

  setPlaying(playing: boolean): void {
    // Pressing play at the end starts again from the beginning.
    if (playing && this.duration > 0 && this.time >= this.duration) this.seek(0);
    this.playing = playing;
    this.emitState();
  }

  toggle(): void {
    this.setPlaying(!this.playing);
  }

  setSpeed(speed: number): void {
    this.speed = speed;
    this.emitState();
  }

  /** Per-frame time updates. */
  subscribe(listener: FrameListener): () => void {
    this.listeners.add(listener);
    listener(this.time);
    return () => this.listeners.delete(listener);
  }

  /** Play state, speed and attachment changes. */
  subscribeState(listener: () => void): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  /** The playhead was moved by hand (a paused view must then draw once). */
  subscribeSeek(listener: () => void): () => void {
    this.seekListeners.add(listener);
    return () => this.seekListeners.delete(listener);
  }

  private emitState(): void {
    for (const listener of this.stateListeners) listener();
  }
}

/** The playhead time as React state, at most `hz` times a second. */
export function usePlaybackTime(playback: Playback, hz = 10): number {
  const [time, setTime] = useState(playback.time);
  useEffect(() => {
    let last = 0;
    return playback.subscribe((t) => {
      const now = performance.now();
      if (now - last >= 1000 / hz) {
        last = now;
        setTime(t);
      }
    });
  }, [playback, hz]);
  return time;
}

/** Re-renders on play/pause, speed and player attachment. */
export function usePlaybackState(playback: Playback): { playing: boolean; speed: number; ready: boolean; duration: number } {
  const [, force] = useState(0);
  useEffect(() => playback.subscribeState(() => force((n) => n + 1)), [playback]);
  return { playing: playback.playing, speed: playback.speed, ready: playback.player !== null, duration: playback.duration };
}
