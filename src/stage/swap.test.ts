import { describe, expect, it } from 'vitest';
import { keepsShown, reframeOnSwap } from './swap';

describe('reframeOnSwap', () => {
  it('keeps the camera for another version of the same scene', () => {
    expect(reframeOnSwap('scene-1', 'scene-1')).toBe(false);
  });

  it('frames another scene afresh', () => {
    expect(reframeOnSwap('scene-1', 'scene-2')).toBe(true);
  });

  it('frames afresh when either id is unknown', () => {
    expect(reframeOnSwap(undefined, 'scene-1')).toBe(true);
    expect(reframeOnSwap('scene-1', undefined)).toBe(true);
    expect(reframeOnSwap(undefined, undefined)).toBe(true);
  });
});

describe('keepsShown', () => {
  const backdrop = (sceneUrl: string) => ({ backdrop: true, content: 'scene', sceneUrl });

  it('holds the scene on screen while the backdrop moves to another version', () => {
    expect(keepsShown('a', true, false, backdrop('b'))).toBe(true);
  });

  it('does not hold it when the same scene is asked for again (a retry)', () => {
    expect(keepsShown('a', true, false, backdrop('a'))).toBe(false);
  });

  it('lets a scene that was still loading go while the held one stays', () => {
    expect(keepsShown('b', false, true, backdrop('c'))).toBe(true);
  });

  it('holds nothing when no scene is held and the loading one is replaced', () => {
    expect(keepsShown('b', false, false, backdrop('c'))).toBe(false);
  });

  it('holds nothing when the studio, the demo or no view takes over', () => {
    expect(keepsShown('a', true, false, { content: 'studio', sceneUrl: 'b' })).toBe(false);
    expect(keepsShown('a', true, false, { backdrop: true, content: 'demo' })).toBe(false);
    expect(keepsShown('a', true, false, { content: 'none' })).toBe(false);
    expect(keepsShown('b', false, true, { content: 'none' })).toBe(false);
  });
});
