import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { ReplayTrack } from './replayFile';
import { TrackCursor, upperBound } from './trackCursor';

/** A track in the file's form: tangents are value changes over their own segment. Missing tangents are zero. */
function track(dimension: 3 | 4, times: number[], values: number[], inTangents?: number[], outTangents?: number[]): ReplayTrack {
  return {
    dimension,
    times: Float64Array.from(times),
    values: Float32Array.from(values),
    inTangents: Float32Array.from(inTangents ?? values.map(() => 0)),
    outTangents: Float32Array.from(outTangents ?? values.map(() => 0)),
  };
}

/** Independent reference: the Hermite segment as the cubic Bezier with control points a third of the way along, by de Casteljau. */
function reference(tr: ReplayTrack, t: number): number[] {
  const { times, values, inTangents, outTangents, dimension: d } = tr;
  const n = times.length;
  const out: number[] = [];
  if (t < times[0]) for (let c = 0; c < d; c++) out.push(values[c]);
  else if (t >= times[n - 1]) for (let c = 0; c < d; c++) out.push(values[(n - 1) * d + c]);
  else {
    let k = 0;
    while (times[k + 1] <= t) k++;
    const s = (t - times[k]) / (times[k + 1] - times[k]);
    for (let c = 0; c < d; c++) {
      const p0 = values[k * d + c];
      const p1 = p0 + outTangents[k * d + c] / 3;
      const p3 = values[(k + 1) * d + c];
      const p2 = p3 - inTangents[(k + 1) * d + c] / 3;
      const lerp = (a: number, b: number) => a + (b - a) * s;
      const a = lerp(p0, p1), b = lerp(p1, p2), e = lerp(p2, p3);
      out.push(lerp(lerp(a, b), lerp(b, e)));
    }
  }
  if (d === 4) {
    const len = Math.hypot(out[0], out[1], out[2], out[3]);
    return out.map((v) => v / len);
  }
  return out;
}

/** A wobbly 3D track with 40 keys at uneven spacing. */
function wobblyPosition(): ReplayTrack {
  const times: number[] = [];
  const values: number[] = [];
  const ins: number[] = [];
  const outs: number[] = [];
  let t = 0.5;
  for (let k = 0; k < 40; k++) {
    times.push(t);
    t += 0.05 + ((k * 37) % 11) * 0.07;
    values.push(Math.sin(k) * 10, k * 0.3, Math.cos(k * 0.7) * 4);
    ins.push(...(k > 0 ? [Math.cos(k), 0.2, -Math.sin(k)] : [0, 0, 0]));
    outs.push(...(k < 39 ? [Math.cos(k + 1), 0.4, Math.sin(k)] : [0, 0, 0]));
  }
  return track(3, times, values, ins, outs);
}

/** Unit-ish rotations about a wandering axis, 30 keys. */
function wobblyRotation(): ReplayTrack {
  const times: number[] = [];
  const values: number[] = [];
  const ins: number[] = [];
  const outs: number[] = [];
  for (let k = 0; k < 30; k++) {
    times.push(k * 0.4);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.sin(k), 1, Math.cos(k)).normalize(), k * 0.5);
    values.push(q.x, q.y, q.z, q.w);
    ins.push(...(k > 0 ? [0.1, -0.2, 0.05, 0.3] : [0, 0, 0, 0]));
    outs.push(...(k < 29 ? [-0.1, 0.2, 0.15, -0.3] : [0, 0, 0, 0]));
  }
  return track(4, times, values, ins, outs);
}

const sampleTimes = (tr: ReplayTrack, count: number) => {
  const end = tr.times[tr.times.length - 1];
  return Array.from({ length: count }, (_, i) => -0.5 + ((end + 1) * i) / (count - 1));
};

describe('TrackCursor evaluation', () => {
  it('matches a reference Hermite evaluation to 1e-6, for playback steps and for seeks', () => {
    const tr = wobblyPosition();
    const target = new THREE.Vector3();
    const stepping = new TrackCursor(tr, target);
    const seeking = new TrackCursor(tr, new THREE.Vector3());
    for (const t of sampleTimes(tr, 2000)) {
      stepping.update(t);
      const expected = reference(tr, t);
      expect(Math.abs(target.x - expected[0])).toBeLessThan(1e-6);
      expect(Math.abs(target.y - expected[1])).toBeLessThan(1e-6);
      expect(Math.abs(target.z - expected[2])).toBeLessThan(1e-6);
      seeking.updateAfterSeek(t);
    }
    // Both cursors ended in the same place.
    expect(seeking.stretchStart).toBe(stepping.stretchStart);
  });

  it('hits the stored values exactly at the keys and holds them outside the track', () => {
    const tr = track(3, [1, 2, 4], [0, 0, 0, 1, 2, 3, -5, 6, 7], [0, 0, 0, 4, 4, 4, 1, 1, 1], [9, 9, 9, 2, 2, 2, 0, 0, 0]);
    const v = new THREE.Vector3();
    const cursor = new TrackCursor(tr, v);
    cursor.update(0);
    expect(v.toArray()).toEqual([0, 0, 0]);
    cursor.update(1);
    expect(v.toArray()).toEqual([0, 0, 0]);
    cursor.update(2);
    expect(v.toArray()).toEqual([1, 2, 3]);
    cursor.update(4);
    expect(v.toArray()).toEqual([-5, 6, 7]);
    cursor.update(100);
    expect(v.toArray()).toEqual([-5, 6, 7]);
  });

  it('uses the stored tangents as value change over the segment', () => {
    // A segment from 0 to 1 whose tangents are both 3 (value change, not slope), sampled at its midpoint.
    const tr = track(3, [0, 2], [0, 0, 0, 1, 0, 0], [0, 0, 0, 3, 0, 0], [3, 0, 0, 0, 0, 0]);
    const v = new THREE.Vector3();
    new TrackCursor(tr, v).updateAfterSeek(1);
    // h00(.5)=.5, h10(.5)=.125, h01(.5)=.5, h11(.5)=-.125: .5*0 + .125*3 + .5*1 - .125*3 = .5
    expect(v.x).toBeCloseTo(0.5, 12);
  });

  it('keeps rotations unit length, including held ones', () => {
    const tr = wobblyRotation();
    const q = new THREE.Quaternion();
    const cursor = new TrackCursor(tr, q);
    for (const t of sampleTimes(tr, 1500)) {
      cursor.update(t);
      expect(Math.abs(q.length() - 1)).toBeLessThan(1e-9);
      const expected = reference(tr, t);
      expect(Math.abs(q.x - expected[0])).toBeLessThan(1e-6);
      expect(Math.abs(q.w - expected[3])).toBeLessThan(1e-6);
    }
    // A stored value that is not quite unit length (quantization) is normalized too.
    const loose = track(4, [0], [0, 0.5, 0, 0.5]);
    new TrackCursor(loose, q).update(0);
    expect(q.length()).toBeCloseTo(1, 12);
  });

  it('gives the same value at one time however the cursor got there', () => {
    const tr = wobblyPosition();
    const target = new THREE.Vector3();
    const cursor = new TrackCursor(tr, target);
    const times = sampleTimes(tr, 300);
    // Forward by steps, backward by jumps, forward by jumps, then the same time twice.
    const order = [...times, ...[...times].reverse(), ...times.filter((_, i) => i % 7 === 0), 3.3, 3.3];
    const fresh = new THREE.Vector3();
    for (const t of order) {
      cursor.update(t);
      new TrackCursor(tr, fresh).updateAfterSeek(t);
      expect(target.toArray()).toEqual(fresh.toArray());
    }
  });
});

describe('TrackCursor sleeping', () => {
  // Holds on [0,2) (value 5), moves on [2,4), holds on [4,6) (value 9), then ends at 6.
  const tr = track(3, [0, 2, 4, 6], [5, 5, 5, 5, 5, 5, 9, 9, 9, 9, 9, 9], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0]);

  it('writes a hold once, skips it, and writes again when the playhead leaves it', () => {
    const v = new THREE.Vector3();
    const cursor = new TrackCursor(tr, v);
    expect(cursor.update(0.5)).toBe(true);
    expect(cursor.holding).toBe(true);
    expect(cursor.update(1)).toBe(false);
    expect(cursor.update(1.99)).toBe(false);
    expect(v.toArray()).toEqual([5, 5, 5]);
    expect(cursor.update(3)).toBe(true);
    expect(cursor.holding).toBe(false);
    expect(cursor.update(3)).toBe(true);
    expect(cursor.update(4.5)).toBe(true);
    expect(cursor.holding).toBe(true);
    expect(v.toArray()).toEqual([9, 9, 9]);
    expect(cursor.update(5)).toBe(false);
    expect(cursor.update(9)).toBe(false); // past the last key: the same value still holds
    expect(cursor.update(10)).toBe(false);
  });

  it('knows the stretch it holds in', () => {
    const cursor = new TrackCursor(tr, new THREE.Vector3());
    cursor.update(1);
    // Before the first key the first value holds, so the hold runs on from the start of the track.
    expect([cursor.stretchStart, cursor.stretchEnd]).toEqual([-Infinity, 2]);
    cursor.update(-1);
    expect([cursor.stretchStart, cursor.stretchEnd]).toEqual([-Infinity, 2]);
    cursor.update(5);
    expect([cursor.stretchStart, cursor.stretchEnd]).toEqual([4, Infinity]);
  });

  it('treats consecutive holds of one value as a single stretch', () => {
    // Ten keys all at 3, then a move to 4.
    const times = Array.from({ length: 11 }, (_, k) => k);
    const values = [...Array(10).fill(3), 4].flatMap((x) => [x, 0, 0]);
    const long = track(3, times, values, undefined, [...Array(30).fill(0)]);
    const v = new THREE.Vector3();
    const cursor = new TrackCursor(long, v);
    expect(cursor.update(0.5)).toBe(true);
    expect([cursor.stretchStart, cursor.stretchEnd]).toEqual([-Infinity, 9]);
    for (let t = 1; t < 9; t += 0.5) expect(cursor.update(t)).toBe(false);
    expect(cursor.update(9.5)).toBe(true);
    expect(cursor.holding).toBe(false);
  });

  it('does not treat a segment with equal values but a tangent as a hold', () => {
    const bump = track(3, [0, 1], [0, 0, 0, 0, 0, 0], undefined, [0, 3, 0, 0, 0, 0]);
    const v = new THREE.Vector3();
    const cursor = new TrackCursor(bump, v);
    cursor.update(0.5);
    expect(cursor.holding).toBe(false);
    expect(v.y).not.toBe(0);
  });
});

describe('upperBound', () => {
  it('counts the times at or before t', () => {
    const times = Float64Array.from([1, 2, 3]);
    expect([0, 1, 1.5, 3, 4].map((t) => upperBound(times, t, 0, 3))).toEqual([0, 1, 1, 3, 3]);
  });
});
