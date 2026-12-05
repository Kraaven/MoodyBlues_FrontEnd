/** Capability and preference checks for the Stage. */

let webgl: boolean | null = null;
let gpu = '';

/**
 * Probes WebGL once: whether a context can be made and what the GPU calls itself. The unmasked renderer
 * name (`WEBGL_debug_renderer_info`) is what tells a software renderer or an old integrated GPU apart; a
 * browser that hides it gives an empty name.
 */
function probe(): boolean {
  if (webgl !== null) return webgl;
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    webgl = Boolean(context);
    if (context) {
      const info = context.getExtension('WEBGL_debug_renderer_info');
      gpu = String(info ? context.getParameter(info.UNMASKED_RENDERER_WEBGL) : '');
      context.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    webgl = false;
  }
  return webgl ?? false;
}

/** True when the browser can create a WebGL context. `?stage=off` forces false, to test the fallback. */
export function webglSupported(): boolean {
  if (new URLSearchParams(window.location.search).get('stage') === 'off') return false;
  return probe();
}

/** The GPU's own name, or an empty string when the browser does not say (or there is no WebGL). */
export function gpuName(): string {
  probe();
  return gpu;
}

const reducedQuery = typeof window !== 'undefined' && 'matchMedia' in window ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

/** True when the user asked for less motion. `?motion=reduce` forces it, for testing. */
export function reducedMotion(): boolean {
  if (new URLSearchParams(window.location.search).get('motion') === 'reduce') return true;
  return reducedQuery?.matches ?? false;
}
