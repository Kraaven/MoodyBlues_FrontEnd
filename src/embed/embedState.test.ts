import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/client';
import type { SharedSessionResponse } from '../api/types';
import { EMBED_PLAYER_ROOT_CLASS, embedState } from './embedState';

const shared = (allowEmbed: boolean) => ({ allowEmbed, notes: null, session: { status: 'Ready' } }) as unknown as SharedSessionResponse;

describe('embedState', () => {
  it('waits for the answer', () => {
    expect(embedState({ data: undefined, error: null, isPending: true })).toEqual({ kind: 'loading' });
  });

  it('plays a recording whose owner allowed embedding', () => {
    const data = shared(true);
    expect(embedState({ data, error: null, isPending: false })).toEqual({ kind: 'ready', shared: data });
  });

  it('refuses one whose owner did not, without handing the session on', () => {
    expect(embedState({ data: shared(false), error: null, isPending: false })).toEqual({ kind: 'refused' });
  });

  it('treats a 404 as an unavailable link and any other failure as an error', () => {
    expect(embedState({ data: undefined, error: new ApiError(404, 'no'), isPending: false })).toEqual({ kind: 'unavailable' });
    const failure = new ApiError(500, 'boom');
    expect(embedState({ data: undefined, error: failure, isPending: false })).toEqual({ kind: 'error', error: failure });
  });

  it('keeps showing a recording that was already loaded when a refresh fails', () => {
    const data = shared(true);
    expect(embedState({ data, error: new ApiError(500, 'blip'), isPending: false }).kind).toBe('ready');
  });
});

describe('embed player root', () => {
  it('has no background, so the stage canvas behind the app shows through', () => {
    expect(EMBED_PLAYER_ROOT_CLASS.split(/\s+/).filter((c) => c.startsWith('bg-'))).toEqual([]);
  });
});
