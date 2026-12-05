import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { BoundsTreeQueue, buildBoundsTreesWhenIdle, disposeBoundsTree, type TreeEnv } from './bvh';

const treeOf = (geometry: THREE.BufferGeometry) => (geometry as unknown as { boundsTree?: object }).boundsTree;

/** A queue on a fake clock: every build costs `cost` ms, and slices run only when the test says so. */
function fakeQueue(cost = 3) {
  let clock = 0;
  const built: THREE.BufferGeometry[] = [];
  let waiting: ((budget: number) => void) | null = null;
  const env: TreeEnv = {
    now: () => clock,
    schedule: (slice) => {
      waiting = slice;
      return () => {
        waiting = null;
      };
    },
    build: (geometry) => {
      clock += cost;
      built.push(geometry);
    },
  };
  return {
    queue: new BoundsTreeQueue(env),
    built,
    /** Runs the pending slice with this budget; false when none was scheduled. */
    runSlice: (budget = 50) => {
      const slice = waiting;
      waiting = null;
      slice?.(budget);
      return slice !== null;
    },
    hasSlice: () => waiting !== null,
  };
}

function sceneOf(count: number) {
  const root = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry);
    mesh.position.x = i * 3;
    root.add(mesh);
  }
  root.updateMatrixWorld(true);
  return { root, geometries };
}

describe('BoundsTreeQueue', () => {
  it('builds nothing until a slice runs, then in slices that respect the time budget', () => {
    const { queue, built, runSlice, hasSlice } = fakeQueue(3);
    const { root } = sceneOf(10);
    queue.add(root);
    expect(built).toHaveLength(0);
    expect(queue.size).toBe(10);

    // 8 ms is the most a slice spends; builds cost 3 ms, so one slice does three (0, 3, 6 ms elapsed before checking).
    runSlice(50);
    expect(built).toHaveLength(3);
    expect(hasSlice()).toBe(true);
    // A smaller idle period than that shortens the slice, but one tree is always built.
    runSlice(0);
    expect(built).toHaveLength(4);
    while (runSlice()) {
      /* drain */
    }
    expect(built).toHaveLength(10);
    expect(queue.size).toBe(0);
    expect(hasSlice()).toBe(false);
  });

  it('builds a geometry on demand, once, and not again in a later slice', () => {
    const { queue, built, runSlice } = fakeQueue();
    const { root, geometries } = sceneOf(4);
    queue.add(root);
    queue.ensure(geometries[3]);
    expect(built).toEqual([geometries[3]]);
    queue.ensure(geometries[3]);
    expect(built).toHaveLength(1);
    while (runSlice()) {
      /* drain */
    }
    expect(built).toHaveLength(4);
    expect(built.filter((g) => g === geometries[3])).toHaveLength(1);
  });

  it('leaves geometry it was never given alone', () => {
    const { queue, built } = fakeQueue();
    queue.ensure(new THREE.BoxGeometry());
    expect(built).toHaveLength(0);
  });

  it('queues a shared geometry once and skips skinned, morphing and already-built meshes', () => {
    const { queue } = fakeQueue();
    const shared = new THREE.BoxGeometry();
    const root = new THREE.Group();
    root.add(new THREE.Mesh(shared), new THREE.Mesh(shared));
    root.add(new THREE.SkinnedMesh(new THREE.BoxGeometry()));
    const morphing = new THREE.BoxGeometry();
    morphing.morphAttributes.position = [morphing.attributes.position.clone()];
    root.add(new THREE.Mesh(morphing));
    const built = new THREE.BoxGeometry();
    (built as unknown as { boundsTree: object }).boundsTree = {};
    root.add(new THREE.Mesh(built));
    queue.add(root);
    expect(queue.size).toBe(1);
  });

  it('stops building what a cancelled scene queued, and forgets a disposed geometry', () => {
    const { queue, built, runSlice } = fakeQueue();
    const first = sceneOf(3);
    const second = sceneOf(2);
    const cancel = queue.add(first.root);
    queue.add(second.root);
    cancel();
    expect(queue.size).toBe(2);
    queue.forget(second.geometries[0]);
    expect(queue.size).toBe(1);
    while (runSlice()) {
      /* drain */
    }
    expect(built).toEqual([second.geometries[1]]);
  });

  it('keeps a slice scheduled at most once', () => {
    const { queue, runSlice } = fakeQueue();
    queue.add(sceneOf(1).root);
    queue.add(sceneOf(1).root);
    expect(runSlice(50)).toBe(true);
    // Everything fitted in the first slice's budget, so nothing is left to schedule.
    expect(runSlice(50)).toBe(false);
  });
});

describe('bounds trees on real meshes', () => {
  it('answer raycasts, are built by the first ray that reaches them, and go with the geometry', () => {
    const geometry = new THREE.BoxGeometry(2, 2, 2);
    const a = new THREE.Mesh(geometry);
    const b = new THREE.Mesh(geometry);
    b.position.x = 10;
    const root = new THREE.Group().add(a, b);
    root.updateMatrixWorld(true);

    // Queued but not built (no idle callback runs in this test).
    buildBoundsTreesWhenIdle(root);
    expect(treeOf(geometry)).toBeUndefined();

    const raycaster = new THREE.Raycaster(new THREE.Vector3(10, 5, 0), new THREE.Vector3(0, -1, 0));
    raycaster.firstHitOnly = true;
    const hits = raycaster.intersectObject(root, true);
    expect(hits).toHaveLength(1);
    expect(hits[0].object).toBe(b);
    expect(hits[0].point.y).toBeCloseTo(1);
    // The ray reached the mesh first, so the tree exists now.
    expect(treeOf(geometry)).toBeInstanceOf(MeshBVH);

    disposeBoundsTree(geometry);
    expect(treeOf(geometry)).toBeUndefined();
  });
});
