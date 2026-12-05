import { describe, expect, it } from 'vitest';
import { formatBytes, formatUsage, maskConnection, sceneTitle } from './format';

describe('sceneTitle', () => {
  const scene = { sceneId: 'guid-1', displayName: null as string | null, unityName: null as string | null };

  it('prefers the name given here, then the Unity name, then the GUID', () => {
    expect(sceneTitle({ ...scene, displayName: 'Mine', unityName: 'Playground' })).toBe('Mine');
    expect(sceneTitle({ ...scene, unityName: 'Playground' })).toBe('Playground');
    expect(sceneTitle(scene)).toBe('guid-1');
  });

  it('ignores blank names', () => {
    expect(sceneTitle({ ...scene, displayName: '  ', unityName: ' Playground ' })).toBe('Playground');
    expect(sceneTitle({ ...scene, displayName: ' ', unityName: '' })).toBe('guid-1');
  });
});

describe('formatUsage', () => {
  it('shows used over limit', () => {
    expect(formatUsage(5, 10)).toBe('5 / 10');
    expect(formatUsage(1024, 2048, formatBytes)).toBe('1.00 KB / 2.00 KB');
  });

  it('treats a limit of 0 as no limit', () => {
    expect(formatUsage(5, 0)).toBe('5 · no limit');
  });
});

describe('maskConnection', () => {
  it('hides most of either key', () => {
    expect(maskConnection('https://mbr_Q7xZ2aSECRET@host.example')).toBe('https://mbr_Q7xZ2a…@host.example');
    expect(maskConnection('https://mbu_Q7xZ2aSECRET@host.example')).toBe('https://mbu_Q7xZ2a…@host.example');
  });
});

describe('admin formatting', () => {
  it('formats byte sizes humanly', async () => {
    const { formatBytes } = await import('./format');
    expect([0, 512, 1024, 1536, 5 * 1024 ** 3, 189 * 1024 ** 3, 2.5 * 1024 ** 4].map(formatBytes)).toEqual(['0 B', '512 B', '1.00 KB', '1.50 KB', '5.00 GB', '189.0 GB', '2.50 TB']);
  });

  it('formats minutes as durations', async () => {
    const { formatMinutes } = await import('./format');
    expect([45, 60, 90, 360, 2880].map(formatMinutes)).toEqual(['45 min', '1 h', '1 h 30 min', '6 h', '2 d']);
  });
});
