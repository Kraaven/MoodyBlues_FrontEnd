import { ApiError } from '../api/client';
import type { SharedSessionResponse } from '../api/types';

export const EMBED_REFUSED = 'Embedding is turned off for this recording';
export const EMBED_UNAVAILABLE = 'This recording is not available';

export type EmbedState =
  /** The share response has not arrived. */
  | { kind: 'loading' }
  /** The link is private, reset, expired or mistyped (the server answers all of those with a 404). */
  | { kind: 'unavailable' }
  /** The link works, but its owner has not allowed it to be embedded. */
  | { kind: 'refused' }
  /** The request failed for another reason (offline, a server error). */
  | { kind: 'error'; error: unknown }
  /** Allowed. The session itself may still be recording or building; the player says so. */
  | { kind: 'ready'; shared: SharedSessionResponse };

/** What the embed page shows, decided from the share query alone. A refused link never starts loading the scene or the replay. */
export function embedState(query: { data: SharedSessionResponse | undefined; error: unknown; isPending: boolean }): EmbedState {
  if (query.error instanceof ApiError && query.error.status === 404) return { kind: 'unavailable' };
  if (query.error && !query.data) return { kind: 'error', error: query.error };
  if (!query.data) return query.isPending ? { kind: 'loading' } : { kind: 'unavailable' };
  if (!query.data.allowEmbed) return { kind: 'refused' };
  return { kind: 'ready', shared: query.data };
}

/**
 * The embed player's root. The one WebGL canvas lives in StageHost at `fixed -z-10` behind the app,
 * so this root must stay transparent: any `bg-*` here paints over the scene.
 */
export const EMBED_PLAYER_ROOT_CLASS = 'fixed inset-0 overflow-hidden';
