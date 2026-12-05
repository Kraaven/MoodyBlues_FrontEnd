import { describe, expect, it } from 'vitest';
import { FrameCap, ShadowScheduler } from './pacing';

describe('ShadowScheduler', () => {
  it('draws no shadow map until something asks', () => {
    const shadows = new ShadowScheduler();
    for (let t = 0; t < 1000; t += 16) expect(shadows.take(t)).toBe(false);
  });

  it('draws once per request, on the next frame', () => {
    const shadows = new ShadowScheduler();
    shadows.request();
    expect(shadows.waiting).toBe(true);
    expect(shadows.take(0)).toBe(true);
    expect(shadows.waiting).toBe(false);
    expect(shadows.take(16)).toBe(false);
  });

  it('follows the player: a frame draws the map only when the player reported motion', () => {
    const shadows = new ShadowScheduler();
    const moved = [true, true, false, false, true, false];
    const drawn = moved.map((m, i) => {
      if (m) shadows.request();
      return shadows.take(i * 16);
    });
    expect(drawn).toEqual(moved);
  });

  it('holds a request that comes too soon until the limit allows it', () => {
    const shadows = new ShadowScheduler(30);
    shadows.request();
    expect(shadows.take(0)).toBe(true);
    shadows.request();
    expect(shadows.take(16)).toBe(false);
    expect(shadows.waiting).toBe(true);
    expect(shadows.take(33)).toBe(true);
    expect(shadows.waiting).toBe(false);
  });

  it('lets a request through again once the limit is removed', () => {
    const shadows = new ShadowScheduler(30);
    shadows.request();
    shadows.take(0);
    shadows.request();
    expect(shadows.take(5)).toBe(false);
    shadows.setLimit(null);
    expect(shadows.take(6)).toBe(true);
  });
});

describe('FrameCap', () => {
  /** Runs a display of `refreshHz` for `seconds`, with a loop that asks for a frame after each one it draws; returns frames drawn. */
  function simulate(cap: FrameCap, refreshHz: number, seconds: number): number[] {
    const interval = 1000 / refreshHz;
    const drawn: number[] = [];
    let queue: ((now: number) => void)[] = [];
    let invalidated = true;
    const invalidate = () => {
      invalidated = true;
    };
    for (let t = 0; t <= seconds * 1000; t += interval) {
      const callbacks = queue;
      queue = [];
      callbacks.forEach((cb) => cb(t));
      if (invalidated) {
        invalidated = false;
        drawn.push(t);
        cap.drawn(t);
        cap.request(t, invalidate, (cb) => queue.push(cb));
      }
    }
    return drawn;
  }

  it('draws at the display rate with no cap', () => {
    expect(simulate(new FrameCap(null), 144, 1).length).toBeGreaterThanOrEqual(144);
  });

  it('holds a 144 Hz display to about 60 frames a second', () => {
    const frames = simulate(new FrameCap(60), 144, 2).length;
    expect(frames).toBeGreaterThan(100);
    expect(frames).toBeLessThan(125);
  });

  it('does not slow a 60 Hz display that has a 60 fps cap, despite timing jitter', () => {
    const frames = simulate(new FrameCap(60), 60, 2).length;
    expect(frames).toBeGreaterThanOrEqual(119);
  });

  it('asks at most once while waiting', () => {
    const cap = new FrameCap(30);
    cap.drawn(0);
    let asked = 0;
    const scheduled: ((now: number) => void)[] = [];
    const invalidate = () => asked++;
    cap.request(1, invalidate, (cb) => scheduled.push(cb));
    cap.request(2, invalidate, (cb) => scheduled.push(cb));
    expect(scheduled).toHaveLength(1);
    scheduled[0](40);
    expect(asked).toBe(1);
  });
});
