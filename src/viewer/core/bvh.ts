import * as THREE from 'three';
import { acceleratedRaycast, MeshBVH } from 'three-mesh-bvh';

/**
 * drei carries its own, older copy of three-mesh-bvh whose type augmentation of `BufferGeometry`
 * wins over ours; the tree is stored through this view so it keeps the version pinned here.
 */
type WithTree = { boundsTree?: MeshBVH };

/**
 * Whether a mesh gets a bounds tree. Skinned and morphing meshes deform on the CPU side of a
 * raycast, which a tree built for the rest pose cannot follow.
 */
function wantsTree(mesh: THREE.Mesh): boolean {
  if (!mesh.isMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh) return false;
  const geometry = mesh.geometry;
  if (!geometry || (geometry as WithTree).boundsTree || !geometry.attributes.position) return false;
  return !(geometry.morphAttributes && Object.keys(geometry.morphAttributes).length > 0);
}

/** The outside world of the queue: a clock, a way to run work when the page is idle, and the build itself. */
export interface TreeEnv {
  now: () => number;
  /** Runs `slice` once the page is idle, with the milliseconds it may use; returns a function that cancels it. */
  schedule: (slice: (budgetMs: number) => void) => () => void;
  build: (geometry: THREE.BufferGeometry) => void;
}

/** The most one slice spends building before it hands the thread back, whatever the idle period allows. */
const SLICE_MS = 8;

/**
 * Builds raycast trees (`MeshBVH`) for a scene's geometry without holding up its first frame. The
 * scene is shown first; this then builds one tree after another in idle-time slices. A raycast that
 * reaches a mesh whose tree is still waiting builds it on the spot (`ensure`), so a click is never
 * slower than the wait for that one tree, and never wrong. A single tree is one slice at least: it
 * cannot be built in pieces, so a very large mesh can overrun its slice by its own build time.
 *
 * Geometries are shared (a replay's copy of a scene uses the same ones), so a geometry is queued once.
 */
export class BoundsTreeQueue {
  private readonly env: TreeEnv;
  private readonly pending = new Set<THREE.BufferGeometry>();
  private cancelSlice: (() => void) | null = null;

  constructor(env: TreeEnv) {
    this.env = env;
  }

  /** Geometries still waiting for their tree. */
  get size(): number {
    return this.pending.size;
  }

  /** Queues every geometry under `root` that needs a tree and starts building. Returns a function that drops what it queued and has not been built yet. */
  add(root: THREE.Object3D): () => void {
    const added: THREE.BufferGeometry[] = [];
    root.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!wantsTree(mesh) || this.pending.has(mesh.geometry)) return;
      this.pending.add(mesh.geometry);
      added.push(mesh.geometry);
    });
    this.start();
    return () => {
      for (const geometry of added) this.pending.delete(geometry);
    };
  }

  /** Builds this geometry's tree now if it is queued; anything else is left alone (the viewer's own helpers never get one). */
  ensure(geometry: THREE.BufferGeometry): void {
    if (!this.pending.delete(geometry)) return;
    this.env.build(geometry);
  }

  /** Forgets a geometry (it is being disposed). */
  forget(geometry: THREE.BufferGeometry): void {
    this.pending.delete(geometry);
  }

  private start(): void {
    if (this.cancelSlice || this.pending.size === 0) return;
    this.cancelSlice = this.env.schedule((budget) => {
      this.cancelSlice = null;
      const begun = this.env.now();
      // At least one tree per slice, or a busy page would never finish; then as many as the budget allows.
      do {
        const next = this.pending.values().next();
        if (next.done) break;
        this.pending.delete(next.value);
        this.env.build(next.value);
      } while (this.env.now() - begun < Math.min(budget, SLICE_MS) && this.pending.size > 0);
      this.start();
    });
  }
}

function browserEnv(): TreeEnv {
  return {
    now: () => performance.now(),
    schedule: (slice) => {
      if (typeof requestIdleCallback === 'function') {
        // The timeout keeps a page that is never quite idle (a playing replay) from waiting for ever.
        const id = requestIdleCallback((deadline) => slice(deadline.timeRemaining()), { timeout: 1000 });
        return () => cancelIdleCallback(id);
      }
      const id = setTimeout(() => slice(SLICE_MS), 50);
      return () => clearTimeout(id);
    },
    build: (geometry) => {
      (geometry as WithTree).boundsTree = new MeshBVH(geometry);
    },
  };
}

const queue = new BoundsTreeQueue(browserEnv());

// Every mesh in the app raycasts through its bounds tree when it has one and falls back to three's
// own triangle loop when it does not (skinned and morphing meshes, the viewer's helpers). A mesh whose
// tree is still queued gets it built here, before the ray is tested.
THREE.Mesh.prototype.raycast = function (this: THREE.Mesh, raycaster: THREE.Raycaster, intersects: THREE.Intersection[]) {
  queue.ensure(this.geometry);
  acceleratedRaycast.call(this, raycaster, intersects);
};

/**
 * Builds the bounds trees of every static mesh geometry under `root` when the page is idle (see
 * {@link BoundsTreeQueue}). Call it after the scene's first frame. Returns a function that stops
 * building the ones not yet done, for when the scene is taken away.
 */
export function buildBoundsTreesWhenIdle(root: THREE.Object3D): () => void {
  return queue.add(root);
}

/** Drops a geometry's bounds tree; called with the geometry's own disposal. */
export function disposeBoundsTree(geometry: THREE.BufferGeometry): void {
  queue.forget(geometry);
  (geometry as WithTree).boundsTree = undefined;
}
