/**
 * How often the Stage does work that need not happen on every display refresh. Two small clocks,
 * both pure (time is passed in) so they are tested without a browser.
 */

/**
 * Decides when the shadow map is drawn. The map is expensive and its picture only changes when a
 * shadow caster moved, a light moved, or a setting changed, so the replay's per-frame answer ("did
 * anything move?") is what asks for it. A tier may also limit how often it is redrawn while things
 * keep moving (`maxHz`); a request that arrives too soon waits and is granted on a later frame.
 */
export class ShadowScheduler {
  private pending = false;
  private last = Number.NEGATIVE_INFINITY;
  private maxHz: number | null;

  /** `maxHz` null: no limit. */
  constructor(maxHz: number | null = null) {
    this.maxHz = maxHz;
  }

  setLimit(maxHz: number | null): void {
    this.maxHz = maxHz;
  }

  /** Something that shows in a shadow changed. */
  request(): void {
    this.pending = true;
  }

  /** Whether a request is waiting (granted or not yet); the caller keeps drawing frames while one is. */
  get waiting(): boolean {
    return this.pending;
  }

  /** True when this frame should draw the shadow map: a request is waiting and the limit allows it. Consumes the request. */
  take(nowMs: number): boolean {
    if (!this.pending) return false;
    if (this.maxHz !== null && nowMs - this.last < 1000 / this.maxHz - 1) return false;
    this.pending = false;
    this.last = nowMs;
    return true;
  }
}

/**
 * Keeps a continuously drawing loop at or under a frame rate. Frames are asked for one at a time
 * (the canvas draws on demand), so the cap is applied when asking: a frame asked for too soon after
 * the last one is deferred until it is due. `null` asks for the display's own rate.
 */
export class FrameCap {
  /** The earliest time the next frame may be drawn. */
  private next = Number.NEGATIVE_INFINITY;
  private waiting = false;
  private hz: number | null;

  constructor(hz: number | null = null) {
    this.hz = hz;
  }

  setRate(hz: number | null): void {
    this.hz = hz;
  }

  /**
   * Marks a frame as drawn at this time. The next slot follows the previous one, not this frame: a display
   * of 144 Hz cannot show exactly 60 frames a second, and measuring from the frame drawn would round every
   * interval up to a whole number of refreshes (about 48 a second). Keeping the slots on their own beat averages
   * out at the cap, with a frame now and then one refresh sooner. A frame that came late starts the beat from now.
   */
  drawn(nowMs: number): void {
    if (this.hz === null) return;
    const following = this.next + 1000 / this.hz;
    this.next = following > nowMs ? following : nowMs + 1000 / this.hz;
  }

  /** Milliseconds until the next frame may be drawn; 0 when one may be drawn now. */
  wait(nowMs: number): number {
    if (this.hz === null) return 0;
    // A frame arriving a millisecond early still counts as on time, or a 60 Hz display with timing jitter would skip every other one.
    return Math.max(0, this.next - 1 - nowMs);
  }

  /**
   * Asks for the next frame through `invalidate`, now or when it is due. A request already waiting is
   * not doubled. `schedule` runs a callback on the next display refresh (requestAnimationFrame).
   */
  request(nowMs: number, invalidate: () => void, schedule: (callback: (now: number) => void) => void): void {
    if (this.waiting) return;
    if (this.wait(nowMs) <= 0) {
      invalidate();
      return;
    }
    this.waiting = true;
    const poll = (now: number) => {
      if (this.wait(now) <= 0) {
        this.waiting = false;
        invalidate();
      } else schedule(poll);
    };
    schedule(poll);
  }
}
