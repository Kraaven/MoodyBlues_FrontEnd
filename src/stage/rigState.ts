import type * as THREE from 'three';

let controlsHaveCamera = false;

/**
 * True while the orbit controls (not a transition) hold the camera. Anything that nudges the camera
 * or the orbit target from outside, like following a moving object, waits for this: during a move
 * the rig rewrites both every frame.
 */
export function orbitHasCamera(): boolean {
  return controlsHaveCamera;
}

export function setOrbitHasCamera(value: boolean): void {
  controlsHaveCamera = value;
}

let nearPlane: number | null = null;

/** A near plane some view insists on (first person sits inside a camera), or null for the rig's own. */
export function nearPlaneOverride(): number | null {
  return nearPlane;
}

export function setNearPlaneOverride(value: number | null): void {
  nearPlane = value;
}

/** Where the camera is looking from and at, as drawn this frame. */
export interface LiveCamera {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

let live: LiveCamera | null = null;

/** The camera as the rig last placed it (drift and parallax included), or null before the first frame. */
export function liveCamera(): LiveCamera | null {
  return live;
}

export function publishCamera(position: THREE.Vector3, target: THREE.Vector3, fov: number): void {
  live = { position: [position.x, position.y, position.z], target: [target.x, target.y, target.z], fov };
}
