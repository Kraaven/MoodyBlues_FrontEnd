import type * as THREE from 'three';

/** How long the held scene's last frame takes to fade away over the scene that replaced it. */
export const FREEZE_FADE_MS = 500;
/** An ease-out: most of the fade happens early, the tail is gentle. */
const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';

/** A still picture of the canvas laid over it, to be faded away. */
export interface FreezeFrame {
  /** Starts the fade (after the new scene has had two frames to appear underneath); the picture removes itself at the end. */
  fade: () => void;
  /** Removes the picture now. Safe to call more than once. */
  end: () => void;
}

/**
 * Takes a picture of what the canvas shows and lays it over the canvas, so the scene under it can be
 * swapped without a visible cut. `draw` must render the frame to keep: it is called here and its
 * result copied in the same task, which is the only time a WebGL canvas can be read without
 * `preserveDrawingBuffer`. The picture has the canvas's pixel size, so it does not shift; it sits next
 * to the canvas, inside whatever dims the Stage, so it is dimmed identically. Returns null when there
 * is nothing to copy (no canvas yet, a lost context).
 */
export function freezeFrame(gl: THREE.WebGLRenderer, draw: () => void): FreezeFrame | null {
  const source = gl.domElement;
  const host = source.parentElement;
  if (!host || source.width === 0 || source.height === 0) return null;
  const overlay = document.createElement('canvas');
  overlay.width = source.width;
  overlay.height = source.height;
  const context = overlay.getContext('2d');
  if (!context) return null;
  try {
    draw();
    context.drawImage(source, 0, 0);
  } catch (err) {
    console.debug('[stage] freeze frame failed:', err);
    return null;
  }
  Object.assign(overlay.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', pointerEvents: 'none', opacity: '1' });
  host.appendChild(overlay);

  let frame = 0;
  let timer = 0;
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(frame);
    window.clearTimeout(timer);
    window.removeEventListener('resize', end);
    overlay.removeEventListener('transitionend', end);
    overlay.remove();
  };
  // A resized canvas no longer matches the picture: it just goes.
  window.addEventListener('resize', end);
  return {
    end,
    fade: () => {
      if (ended) return;
      overlay.addEventListener('transitionend', end);
      // The fallback also covers a hidden tab, which draws no frames and runs no transitions.
      timer = window.setTimeout(end, FREEZE_FADE_MS * 2);
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          overlay.style.transition = `opacity ${FREEZE_FADE_MS}ms ${EASE_OUT}`;
          overlay.style.opacity = '0';
        });
      });
    },
  };
}
