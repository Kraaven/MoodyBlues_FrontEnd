/**
 * The studio's code, loaded on demand: three.js, the replay engine and every tool window. A page that
 * is likely to open a recording calls `loadStudio` early (the imports are cached), so the route has no fallback to show.
 */
export const loadStudioPage = () => import('./StudioPage');
/** What the studio draws inside the Stage's canvas. */
export const loadStudioContent = () => import('./StudioContent');

/** Both chunks, for a page that is about to open the studio. */
export const loadStudio = () => Promise.all([loadStudioPage(), loadStudioContent()]);
