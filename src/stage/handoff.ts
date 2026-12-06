import type { MouseEvent } from 'react';
import { create } from 'zustand';
import { reducedMotion } from './support';
import { liveCamera } from './rigState';
import { useStage } from './store';

/** How long the project home takes to fade out (and back in). */
export const HOME_FADE_MS = 220;
/** How long a page gets to settle after the studio closes: its UI fades in and its backdrop eases in. */
const RETURN_WINDOW_MS = 1500;

/**
 * The studio's controls: `still` (shown, no motion), `held` (waiting for the opening flight), `in`
 * (sliding in from their edges) and `out` (sliding back to them, on the way home).
 */
export type Chrome = 'still' | 'held' | 'in' | 'out';

interface Handoff {
  /** The project home is fading out towards a recording: its UI is hidden and takes no clicks. */
  leaving: boolean;
  /**
   * The scene version the camera is already framed on, while a recording of it is opening from the
   * project home. The studio keeps the camera where it is instead of framing the scene again.
   */
  entering: string | null;
  chrome: Chrome;
  /** When the studio last closed (ms since the epoch), 0 for never; the page after it fades in. */
  closedAt: number;
  /** The next backdrop scene to be built flies the camera back to the whole-scene view. */
  reframe: boolean;
}

/**
 * The hand-over between the project home and the studio, in both directions. The two are separate
 * routes, so what one wants of the other travels here: which scene the camera is already framed on,
 * whether the home's UI is out, how the studio's controls are moving.
 */
export const useHandoff = create<Handoff>(() => ({ leaving: false, entering: null, chrome: 'still', closedAt: 0, reframe: false }));

/** Whether the studio closed a moment ago, so the page that replaces it eases in rather than cuts. */
export function justClosed(): boolean {
  const { closedAt } = useHandoff.getState();
  return closedAt > 0 && Date.now() - closedAt < RETURN_WINDOW_MS && !reducedMotion();
}

/** A click that the browser would handle as "open here": the left button, no modifiers, no new tab. */
export function isPlainClick(e: MouseEvent<HTMLElement>): boolean {
  const target = (e.currentTarget as HTMLAnchorElement).target;
  return e.button === 0 && !e.defaultPrevented && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && (!target || target === '_self');
}

/**
 * Leaves the project home for a recording: the page fades out, the stage rises to full, and the
 * camera stops where it is (drift and parallax included, so it does not swing back to the plain
 * framing), then `go` navigates. Where the backdrop is not showing a framed scene (or motion is
 * reduced) there is nothing to carry over and `go` runs at once.
 */
export function leaveHome(go: () => void): void {
  const stage = useStage.getState();
  const framed = stage.view.backdrop && stage.view.scene && stage.framedKey === stage.view.scene.url ? stage.framedKey : null;
  const live = liveCamera();
  if (!framed || !live || reducedMotion()) {
    go();
    return;
  }
  stage.setCameraPose({ position: live.position, target: live.target, fov: live.fov }, 0, false);
  stage.setDim(1, HOME_FADE_MS);
  useHandoff.setState({ leaving: true, entering: framed, chrome: 'held' });
  setTimeout(go, HOME_FADE_MS);
}

/** Whether `url` is the scene a recording is opening on with the camera already framed for it. */
export function holdsFraming(url: string): boolean {
  return useHandoff.getState().entering === url;
}

/** The opening flight has begun (or there is none): the controls come in, and the camera is the studio's own. */
export function releaseEntry(): void {
  const { entering, chrome } = useHandoff.getState();
  if (entering === null && chrome !== 'held') return;
  useHandoff.setState({ entering: null, chrome: chrome === 'held' ? 'in' : chrome });
}

let settling: ReturnType<typeof setTimeout> | null = null;

/**
 * Called by the studio page while it is mounted. When it unmounts (however the user left: the Back
 * button, the browser's, a link) the page that replaces it eases in and a backdrop flies the camera back
 * to the whole-scene view. The rest is reset a tick later, so a remount (React's strict mode) keeps it.
 */
export function studioOpen(): () => void {
  if (settling !== null) clearTimeout(settling);
  settling = null;
  useHandoff.setState({ closedAt: 0, reframe: false });
  return () => {
    useHandoff.setState({ closedAt: Date.now(), reframe: true });
    settling = setTimeout(() => {
      settling = null;
      useHandoff.setState({ entering: null, chrome: 'still' });
    }, 0);
  };
}

/** Consumes the request for the backdrop's scene to fly back to its whole-scene framing. */
export function takeReframe(): boolean {
  if (!useHandoff.getState().reframe) return false;
  useHandoff.setState({ reframe: false });
  return true;
}
