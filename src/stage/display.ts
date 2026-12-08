import type * as THREE from 'three';
import { create } from 'zustand';
import type { RestPose } from './restPose';
import type { SceneBounds } from './SceneContent';

/** How long the camera glides back to the whole scene when the page behind the studio asks for it. */
export const REFRAME_MS = 1000;

/**
 * The scene on screen: what the one persistent layer built and what the content on top of it (the studio) attaches to.
 * `root` is the DISPLAY copy (a clone of `master`, which stays pristine for snapshots and the inspector).
 */
interface Display {
  url: string | null;
  root: THREE.Object3D | null;
  master: THREE.Object3D | null;
  bounds: SceneBounds | null;
  /** The copy as it was made: what a replay's changes are undone to. */
  rest: RestPose | null;
}

export const useDisplay = create<Display>(() => ({ url: null, root: null, master: null, bounds: null, rest: null }));
