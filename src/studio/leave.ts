import { useHandoff } from '../stage/handoff';
import { DEFAULT_CAMERA, NO_INSET, regionFill, useStage } from '../stage/store';
import { reducedMotion } from '../stage/support';
import { BACKDROP_DIM } from '../stage/useProjectBackdrop';
import { FRAME_DIRECTION, framePose } from '../viewer/core/gltf';
import type { Playback } from './playback';
import { useStudio } from './studioStore';

/** How long the camera takes to fly back out to the whole scene (the controls slide away in 150ms, see tokens.css). */
const LEAVE_FLY_MS = 500;

/**
 * Leaves a recording for the project home: playback stops, the controls slide back to their edges, and
 * the camera flies out to the whole scene exactly as the home's backdrop frames it (its fill, its
 * direction and field of view) while the stage eases to the backdrop's dim. Then `go` navigates, and the
 * home fades in over a camera that is already where its backdrop wants it. Where there is no scene to
 * frame (or motion is reduced) it just stops and `go` runs at once.
 */
export function leaveStudio(playback: Playback, go: () => void): void {
  if (useHandoff.getState().chrome === 'out') return;
  playback.setPlaying(false);
  const { master } = useStudio.getState();
  const fill = regionFill(window.innerWidth, window.innerHeight, NO_INSET);
  const pose = master && !reducedMotion() ? framePose(master, DEFAULT_CAMERA.fov, { direction: FRAME_DIRECTION, fill }) : null;
  if (!pose) {
    go();
    return;
  }
  // A focused camera would fight the flight, as it does a frame request.
  useStudio.getState().setFocusCamera(null);
  useHandoff.setState({ chrome: 'out' });
  const stage = useStage.getState();
  stage.setCameraPose({ position: pose.position, target: pose.target, fov: DEFAULT_CAMERA.fov }, LEAVE_FLY_MS);
  stage.setDim(BACKDROP_DIM, LEAVE_FLY_MS);
  setTimeout(go, LEAVE_FLY_MS);
}
