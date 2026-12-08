import { useEffect } from 'react';
import { prefetcher } from './prefetcher';

/** Tells the prefetcher which project (and selected scene) the user is in, so those download first. Undefined on the lobby. */
export function usePrefetchFocus(projectId: string | undefined, sceneId?: string | null): void {
  useEffect(() => {
    prefetcher.focus(projectId ?? null, sceneId ?? null);
    return () => prefetcher.focus(null);
  }, [projectId, sceneId]);
}
