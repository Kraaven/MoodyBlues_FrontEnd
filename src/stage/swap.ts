/**
 * The decisions behind swapping the backdrop from one scene version to another while the first stays
 * on screen (see SceneLayer). Kept apart from the layer so they can be tested without a canvas.
 */

/** The part of the Stage's view that decides whether the scene on screen is kept. */
export interface NextView {
  backdrop?: boolean;
  content: string;
  sceneUrl?: string;
}

/**
 * Whether the camera flies to the new scene's whole-scene framing at the swap. A version of the same
 * scene keeps the camera exactly where it is; another scene, or one whose id is unknown on either
 * side, is framed afresh.
 */
export function reframeOnSwap(from: string | undefined, to: string | undefined): boolean {
  return !from || !to || from !== to;
}

/**
 * Whether the layer's cleanup for the scene at `url` leaves the scene on screen in place (the next
 * backdrop scene replaces it once it is ready) instead of tearing it down. `shownHere` is whether this
 * `url` is the one on screen, `holding` whether another scene is already being held by an earlier swap.
 * Only a backdrop that goes on to show a scene keeps anything: the studio, another page and the demo
 * start from nothing, as does a retry of the very scene on screen.
 */
export function keepsShown(url: string, shownHere: boolean, holding: boolean, next: NextView): boolean {
  if (!next.backdrop || next.content !== 'scene' || !next.sceneUrl) return false;
  return shownHere ? next.sceneUrl !== url : holding;
}
