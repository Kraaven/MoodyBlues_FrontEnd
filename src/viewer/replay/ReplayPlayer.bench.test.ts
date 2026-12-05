import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { parseReplay, ReplayObjectKind } from './replayFile';
import { ReplayPlayer } from './ReplayPlayer';
import { buildReplay } from './testReplay';

const OBJECTS = 2000;
const KEY_SPACING = 0.25;
const DURATION = 60;

/** Every object has a position track with a key every 0.25 s. `awake` is the share of objects moving at any moment; the rest hold. */
function synthetic(awake: number) {
  const keys = Math.round(DURATION / KEY_SPACING) + 1;
  const times = Array.from({ length: keys }, (_, k) => k * KEY_SPACING);
  const root = new THREE.Group();
  const nodes: THREE.Object3D[] = [];
  const objects: { id: number; kind: number; parent?: number }[] = [];
  const tracks: { objectId: number; channel: 0 | 1 | 2; times: number[]; values: number[]; inTangents: number[]; outTangents: number[] }[] = [];

  const period = Math.max(1, Math.round(1 / Math.max(awake, 1e-9)));
  for (let i = 0; i < OBJECTS; i++) {
    const id = i + 1;
    const node = new THREE.Group();
    node.userData.objectId = id;
    nodes.push(node);
    // Every tenth object is a group the next nine hang under.
    const parentId = i % 10 === 0 ? 0 : i - (i % 10) + 1;
    (parentId === 0 ? root : nodes[parentId - 1]).add(node);
    objects.push({ id, kind: ReplayObjectKind.Scene, parent: parentId });

    // Segment k (key k to k+1) moves when its 20-second slot is this object's turn; otherwise it holds.
    const moving = (k: number) => k < keys - 1 && (Math.floor(k * KEY_SPACING) + i) % period === 0 && awake > 0;
    const values: number[] = [];
    const ins: number[] = [];
    const outs: number[] = [];
    let p = [i % 7, 0, i % 11];
    for (let k = 0; k < keys; k++) {
      values.push(...p);
      const slope = [Math.sin(k * 0.3 + i), 0.5, Math.cos(k * 0.2 + i)];
      outs.push(...(moving(k) ? slope : [0, 0, 0]));
      ins.push(...(k > 0 && moving(k - 1) ? slope : [0, 0, 0]));
      if (moving(k)) p = p.map((v, c) => v + slope[c] * KEY_SPACING);
    }
    tracks.push({ objectId: id, channel: 0, times, values, inTangents: ins, outTangents: outs });
  }
  const replay = parseReplay(buildReplay({ duration: DURATION, objects, tracks }));
  return { root, replay };
}

/** Reports the per-frame update cost with 2,000 recorded objects. Fast enough to keep in the suite; it asserts nothing about speed. */
describe('ReplayPlayer frame cost (2,000 objects)', () => {
  for (const [label, awake] of [['all asleep', 0], ['10% moving', 0.1], ['all moving', 1]] as const) {
    it(label, () => {
      const { root, replay } = synthetic(awake);
      const player = new ReplayPlayer(root, replay);
      const frames = 600;
      let updateMs = 0;
      let matrixMs = 0;
      for (let f = 0; f < frames; f++) {
        const t0 = performance.now();
        player.update(1 / 60);
        const t1 = performance.now();
        root.updateMatrixWorld();
        const t2 = performance.now();
        if (f >= 60) {
          updateMs += t1 - t0;
          matrixMs += t2 - t1;
        }
      }
      const n = frames - 60;
      console.info(`[bench] ${label}: update ${((updateMs / n) * 1000).toFixed(1)} us/frame, updateMatrixWorld ${((matrixMs / n) * 1000).toFixed(1)} us/frame`);
      expect(updateMs).toBeGreaterThanOrEqual(0);
      player.dispose();
    });
  }
});
