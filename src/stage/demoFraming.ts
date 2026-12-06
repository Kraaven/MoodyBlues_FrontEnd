type Vec3 = [number, number, number];
export interface FramedPose {
  position: Vec3;
  target: Vec3;
  fov: number;
}

/**
 * The demo's courtyard has to fit whatever window it is shown in. The camera's field of view is for the
 * whole canvas and the window is only a part of it, so a short window (the phone's strip of scene) would
 * show a slice of the courtyard at the desktop's fov. This widens the fov, and past a comfortable angle
 * pulls the camera back instead, until the window sees what the desktop's window does.
 */

/** Half-height and half-width of the view the courtyard needs, as tangents: the desktop window (about square) at fov 32. */
const NEED_VERTICAL = 0.272;
const NEED_HORIZONTAL = 0.262;
/** Wider than this looks bent; the camera moves back instead. */
const MAX_FOV = 50;

export function framedDemoPose(base: FramedPose, width: number, height: number, canvasHeight: number): FramedPose {
  if (width <= 0 || height <= 0 || canvasHeight <= 0) return base;
  const half = Math.max(NEED_VERTICAL, NEED_HORIZONTAL / (width / height));
  // Tangent of the canvas's half fov that gives the window `half`.
  const wanted = half * (canvasHeight / height);
  const maxTan = Math.tan((MAX_FOV * Math.PI) / 360);
  const tan = Math.min(wanted, maxTan);
  const back = Math.max(1, wanted / tan);
  // Half-degree steps, so scrolling and address-bar changes do not re-send the view.
  const fov = Math.round(((2 * Math.atan(tan) * 180) / Math.PI) * 2) / 2;
  const [tx, ty, tz] = base.target;
  const k = Math.round(back * 20) / 20;
  const position: Vec3 = [tx + (base.position[0] - tx) * k, ty + (base.position[1] - ty) * k, tz + (base.position[2] - tz) * k];
  return { position, target: base.target, fov };
}
