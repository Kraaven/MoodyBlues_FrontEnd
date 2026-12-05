import { TIERS, type QualityTier, type TierSpec } from '../viewer/core/look';
import { freshProfile, tierDown, tierUp, type DeviceProfile } from './deviceProfile';

/**
 * The learning half of the quality system. While the replay plays (or the camera moves) every frame's
 * time is fed in; the governor decides when the frame budget is being missed for good and what to
 * give up, and when there has been enough headroom to try something better on the next visit. It
 * holds no browser state: the clock and the storage are the caller's, so every rule is tested alone.
 *
 * Down, at once: a sustained miss steps down one rung of the ladder, cheapest loss first: the pixel
 * ratio to the tier's minimum, then realtime shadows, then the outline selection (a tint is cheaper).
 * A canvas cannot change its antialiasing, so whatever needs more than the pixel ratio is saved as a
 * cheaper TIER for the next visit; the canvas is never rebuilt mid-session.
 *
 * Up, slowly: ten minutes of steady headroom, with nothing stepped down, lets the next visit try
 * one step better (shadows back, then the pixel ratio, then the next tier up). A tier raised this way is
 * a trial: if the next visit has to step down at all, it goes back and that tier is never tried again.
 */

/** Frames judged together; at 60 Hz about a second and a half. */
export const WINDOW = 90;
/** The window is judged again after this many new frames. */
export const EVAL_EVERY = 30;
/** A window whose median frame is slower than this (under about 42 fps) is a sustained miss. */
export const MISS_MS = 24;
/** A window whose slowest 5% are still faster than this has headroom. A 60 Hz display cannot show more: it sets the pace. */
export const HEALTHY_MS = 20;
/** A gap this long is a pause, not a slow frame: nothing was moving. The window starts again after it. */
export const GAP_MS = 250;
/** Frames ignored after a pause: the first ones pay for shaders, uploads and a cold cache. */
export const SETTLE_FRAMES = 20;
/** Seconds of steady headroom that earn a step up. */
export const HEADROOM_SECONDS = 600;
/** Frames kept for the summary saved with the profile. */
const SUMMARY_FRAMES = 300;

/** What is applied on top of the tier right now: the things that can change without rebuilding the canvas. */
export interface Runtime {
  /** The pixel-ratio ceiling. */
  dpr: number;
  shadows: boolean;
  selection: 'outline' | 'tint';
}

export type Rung = 'pixelRatio' | 'shadows' | 'selection';

/** The runtime a session starts with: the tier's own, as far as the saved profile (if any) already gave up. */
export function startRuntime(tier: QualityTier, profile: DeviceProfile | null): Runtime {
  const spec = TIERS[tier];
  return {
    dpr: profile ? Math.min(Math.max(profile.pixelRatio, spec.dprMin), spec.dprMax) : spec.dprMax,
    shadows: profile ? profile.shadows : true,
    selection: spec.selection,
  };
}

/**
 * One rung down the ladder, or null when nothing is left to give up. `shadowsDrawn` is whether shadows are
 * being drawn at all (the Low tier in a lightmapped game look, or the user's setting, may have them off already):
 * giving up shadows that are not drawn would spend a rung and gain nothing, so that rung is skipped.
 */
export function stepDown(runtime: Runtime, spec: TierSpec, shadowsDrawn = true): { runtime: Runtime; rung: Rung } | null {
  if (runtime.dpr > spec.dprMin) return { runtime: { ...runtime, dpr: spec.dprMin }, rung: 'pixelRatio' };
  if (runtime.shadows && shadowsDrawn) return { runtime: { ...runtime, shadows: false }, rung: 'shadows' };
  if (runtime.selection === 'outline') return { runtime: { ...runtime, selection: 'tint' }, rung: 'selection' };
  return null;
}

export function median(sorted: ArrayLike<number>): number {
  return sorted.length === 0 ? 0 : sorted[Math.floor((sorted.length - 1) / 2)];
}

/** The value `p` (0 to 1) of the way up an ascending list. */
export function percentile(sorted: ArrayLike<number>, p: number): number {
  return sorted.length === 0 ? 0 : sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
}

function ascending(values: readonly number[]): number[] {
  return [...values].sort((a, b) => a - b);
}

/** What the governor decided on a frame, for the caller to apply and save. */
export type GovernorEvent =
  | { kind: 'down'; rung: Rung | 'exhausted'; runtime: Runtime }
  /** Enough headroom: the profile now holds a better start for the next visit (the running session is left as it is). */
  | { kind: 'up' };

export class QualityGovernor {
  runtime: Runtime;
  private readonly tier: QualityTier;
  private readonly spec: TierSpec;
  /** What the next visit starts with; the profile this session saves. */
  private next: DeviceProfile;
  private readonly trial: boolean;
  private window: number[] = [];
  private recent: number[] = [];
  private settling = SETTLE_FRAMES;
  private sinceEval = 0;
  private headroom = 0;
  private lowered = false;
  private raised = false;

  /** `profile` is what was saved for this device (null on a first visit), `tier` the tier the canvas was made with. */
  constructor(tier: QualityTier, profile: DeviceProfile | null, now: number) {
    this.tier = tier;
    this.spec = TIERS[tier];
    this.runtime = startRuntime(tier, profile);
    this.next = profile && profile.tier === tier ? { ...profile } : freshProfile(tier, now);
    this.trial = profile?.tier === tier && profile.trial;
  }

  /** Seconds of steady headroom collected so far. */
  get headroomSeconds(): number {
    return this.headroom;
  }

  /** Feeds one frame's time (the gap since the previous drawn frame, in milliseconds). `shadowsDrawn` says whether shadows are on screen now; asked only when a rung is to be given up. */
  push(ms: number, now: number, shadowsDrawn: () => boolean = () => true): GovernorEvent | null {
    if (!(ms > 0)) return null;
    if (ms > GAP_MS) {
      // Nothing was moving: start the window again, and let the next frames settle.
      this.window = [];
      this.sinceEval = 0;
      this.settling = SETTLE_FRAMES;
      return null;
    }
    if (this.settling > 0) {
      this.settling--;
      return null;
    }
    this.recent.push(ms);
    if (this.recent.length > SUMMARY_FRAMES) this.recent.shift();
    this.window.push(ms);
    if (this.window.length > WINDOW) this.window.shift();
    this.sinceEval++;
    if (this.window.length < WINDOW || this.sinceEval < EVAL_EVERY) return null;
    this.sinceEval = 0;

    const sorted = ascending(this.window);
    if (median(sorted) > MISS_MS) return this.miss(now, shadowsDrawn());
    if (percentile(sorted, 0.95) > HEALTHY_MS) {
      // Not a miss, but not steady either.
      this.headroom = 0;
      return null;
    }
    this.headroom += this.window.slice(-EVAL_EVERY).reduce((a, b) => a + b, 0) / 1000;
    if (!this.lowered && !this.raised && this.headroom >= HEADROOM_SECONDS) return this.raise(now);
    return null;
  }

  /** The profile to save, with the frame times measured so far. */
  profile(now: number): DeviceProfile {
    const sorted = ascending(this.recent);
    return { ...this.next, medianMs: median(sorted), p95Ms: percentile(sorted, 0.95), updated: now };
  }

  /** Frames measured; a session too short to say anything should not overwrite what was learnt. */
  get measured(): number {
    return this.recent.length;
  }

  private miss(now: number, shadowsDrawn: boolean): GovernorEvent {
    this.headroom = 0;
    this.window = [];
    this.sinceEval = 0;
    this.lowered = true;
    const step = stepDown(this.runtime, this.spec, shadowsDrawn);
    if (step) this.runtime = step.runtime;
    const rung = step ? step.rung : 'exhausted';
    const cheaper = tierDown(this.tier);

    if (this.trial && cheaper) {
      // The tier that was tried does not hold: back to the one before, and never to this one again.
      this.next = { ...freshProfile(cheaper, now), blocked: this.tier };
    } else if (rung === 'pixelRatio') {
      this.next = { ...this.next, pixelRatio: this.runtime.dpr, updated: now };
    } else if (cheaper) {
      // Past the pixel ratio the canvas itself is too much: the next visit starts a tier down, fresh.
      this.next = { ...freshProfile(cheaper, now), blocked: this.next.blocked };
    } else {
      this.next = { ...this.next, pixelRatio: this.runtime.dpr, shadows: this.runtime.shadows, trial: false, updated: now };
    }
    return { kind: 'down', rung, runtime: this.runtime };
  }

  private raise(now: number): GovernorEvent {
    this.raised = true;
    const next = this.next;
    if (!next.shadows) this.next = { ...next, shadows: true, trial: false, updated: now };
    else if (next.pixelRatio < this.spec.dprMax) this.next = { ...next, pixelRatio: this.spec.dprMax, trial: false, updated: now };
    else {
      const better = tierUp(this.tier);
      if (better && better !== next.blocked) this.next = { ...freshProfile(better, now), trial: true, blocked: next.blocked };
      // At the best tier, or the one above failed before: the trial (if this was one) has proved itself.
      else this.next = { ...next, trial: false, updated: now };
    }
    return { kind: 'up' };
  }
}
