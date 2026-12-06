/**
 * The studio's code, loaded on demand: three.js, the replay engine and every tool window. A page that
 * is likely to open a recording calls this early (the import is cached), so the route has no fallback to show.
 */
export const loadStudioPage = () => import('./StudioPage');
