import * as THREE from 'three';
import type { ReplayTrack } from './replayFile';

/**
 * Evaluates one replay track straight from the file's own form, without converting it to another
 * keyframe representation.
 *
 * A segment from key k to key k+1 is the cubic Hermite curve through the stored values with the
 * stored tangents, which the file keeps as value changes over their own segment (slope times
 * segment length, "m*dt"). With s = (t - t_k) / dt that is
 *
 *     v(s) = h00(s) v_k + h10(s) out_k + h01(s) v_k+1 + h11(s) in_k+1
 *
 * and no division or multiplication by dt is needed. Before the first key the first value holds,
 * after the last key the last one.
 *
 * The cursor remembers where the playhead is in the track as `next`, the number of keys at or
 * before it (0 .. n): 0 is before the first key, n is at or after the last, anything between is
 * the segment from key next-1 to key next. Playback steps it forward a key at a time; a seek finds
 * the place by binary search.
 *
 * A segment that holds still (equal values at both ends, zero tangents) never changes the target,
 * and neither does a run of such segments, which all hold the same value. Once that value has been
 * written the cursor skips the whole run until the playhead leaves it.
 */

/** The segments (and the two ends) of a track that hold one value, by `next`. Shared by every cursor on the track. */
const holdCache = new WeakMap<ReplayTrack, Uint8Array>();

function holdStates(track: ReplayTrack): Uint8Array {
  let hold = holdCache.get(track);
  if (hold) return hold;
  const { dimension: dim, values, inTangents, outTangents } = track;
  const n = track.times.length;
  hold = new Uint8Array(n + 1);
  hold[0] = 1;
  hold[n] = 1;
  for (let k = 0; k + 1 < n; k++) {
    let still = 1;
    for (let c = 0; c < dim && still; c++) {
      const a = k * dim + c;
      const b = a + dim;
      if (values[a] !== values[b] || outTangents[a] !== 0 || inTangents[b] !== 0) still = 0;
    }
    hold[k + 1] = still;
  }
  holdCache.set(track, hold);
  return hold;
}

/** How many keys ahead of the cursor playback steps one at a time before falling back to a binary search. */
const MAX_STEPS = 8;

/** The index of the first time greater than t within [lo, hi): the number of keys at or before t. */
export function upperBound(times: Float64Array, t: number, lo: number, hi: number): number {
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (times[mid] <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export class TrackCursor {
  readonly track: ReplayTrack;
  private readonly target: THREE.Vector3 | THREE.Quaternion;
  private readonly hold: Uint8Array;
  private next = 0;
  /**
   * The run of holding `next` values (first to last, inclusive) whose value is in the target; empty
   * (first > last) when the target holds a value from a moving segment or nothing yet.
   */
  private runFirst = 1;
  private runLast = 0;

  /** @param target The vector (position, scale) or quaternion (rotation) the track writes into. */
  constructor(track: ReplayTrack, target: THREE.Vector3 | THREE.Quaternion) {
    this.track = track;
    this.target = target;
    this.hold = holdStates(track);
  }

  /** Whether the playhead is in a stretch where the track holds one value. */
  get holding(): boolean {
    return this.hold[this.next] === 1;
  }

  /** While {@link holding}: the first time of the stretch of equal holds the playhead is in (-Infinity from the start of the track). */
  get stretchStart(): number {
    return this.runFirst === 0 ? -Infinity : this.track.times[this.runFirst - 1];
  }

  /** While {@link holding}: the first time after that stretch (Infinity if it lasts to the end of the track). */
  get stretchEnd(): number {
    return this.runLast === this.track.times.length ? Infinity : this.track.times[this.runLast];
  }

  /** Finds the playhead by binary search. */
  seek(t: number): void {
    const n = this.track.times.length;
    this.next = upperBound(this.track.times, t, 0, n);
  }

  /** Steps forward from the current key, searching only when the playhead is behind the cursor or far ahead. */
  advance(t: number): void {
    const { times } = this.track;
    const n = times.length;
    let next = this.next;
    if (next > 0 && t < times[next - 1]) {
      this.next = upperBound(times, t, 0, next - 1);
      return;
    }
    for (let steps = 0; next < n && t >= times[next]; steps++) {
      if (steps === MAX_STEPS) {
        this.next = upperBound(times, t, next, n);
        return;
      }
      next++;
    }
    this.next = next;
  }

  /**
   * Moves the cursor to time t and writes the value there into the target, unless the track holds
   * and that value is already in it. Returns whether it wrote.
   */
  update(t: number): boolean {
    this.advance(t);
    return this.write(t);
  }

  /** Like {@link update}, finding the playhead by binary search. */
  updateAfterSeek(t: number): boolean {
    this.seek(t);
    return this.write(t);
  }

  /** Finds the run of holding `next` values around the current one. */
  private findRun(): void {
    const n = this.track.times.length;
    let first = this.next;
    let last = this.next;
    while (first > 0 && this.hold[first - 1] === 1) first--;
    while (last < n && this.hold[last + 1] === 1) last++;
    this.runFirst = first;
    this.runLast = last;
  }

  private write(t: number): boolean {
    const next = this.next;
    if (this.hold[next] === 1) {
      if (next >= this.runFirst && next <= this.runLast) return false;
      this.findRun();
    } else {
      this.runFirst = 1;
      this.runLast = 0;
    }

    const { times, values, inTangents, outTangents, dimension: dim } = this.track;
    const n = times.length;
    const v = scratch;

    if (this.hold[next] === 1) {
      const o = (next === 0 ? 0 : next === n ? n - 1 : next - 1) * dim;
      for (let c = 0; c < dim; c++) v[c] = values[o + c];
    } else {
      const k = next - 1;
      const t0 = times[k];
      const s = (t - t0) / (times[next] - t0);
      const s2 = s * s;
      const s3 = s2 * s;
      const h00 = 2 * s3 - 3 * s2 + 1;
      const h10 = s3 - 2 * s2 + s;
      const h01 = -2 * s3 + 3 * s2;
      const h11 = s3 - s2;
      const a = k * dim;
      const b = next * dim;
      for (let c = 0; c < dim; c++) {
        v[c] = h00 * values[a + c] + h10 * outTangents[a + c] + h01 * values[b + c] + h11 * inTangents[b + c];
      }
    }

    if (dim === 3) {
      (this.target as THREE.Vector3).set(v[0], v[1], v[2]);
    } else {
      // The backend measured the fitting error on the normalized curve, so the output is unit length.
      const len = Math.hypot(v[0], v[1], v[2], v[3]) || 1;
      (this.target as THREE.Quaternion).set(v[0] / len, v[1] / len, v[2] / len, v[3] / len);
    }
    return true;
  }
}

const scratch = new Float64Array(4);
