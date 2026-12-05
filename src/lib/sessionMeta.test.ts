import { describe, expect, it } from 'vitest';
import { hasMetadata, metadataLine, NO_METADATA } from './sessionMeta';

describe('session metadata', () => {
  it('writes the parts the client sent, in a fixed order', () => {
    expect(metadataLine({ ...NO_METADATA, unityVersion: '6000.0.3', buildVersion: '1.4.2', platform: 'Android' })).toBe('build 1.4.2 · Android · Unity 6000.0.3');
    expect(metadataLine({ ...NO_METADATA, platform: 'WindowsPlayer' })).toBe('WindowsPlayer');
  });

  it('is empty for a recording without metadata', () => {
    expect(metadataLine(NO_METADATA)).toBe('');
    expect(metadataLine(undefined)).toBe('');
    expect(hasMetadata(NO_METADATA)).toBe(false);
  });

  it('counts a label or a tag as metadata', () => {
    expect(hasMetadata({ ...NO_METADATA, label: 'smoke' })).toBe(true);
    expect(hasMetadata({ ...NO_METADATA, tags: ['ci'] })).toBe(true);
  });
});
