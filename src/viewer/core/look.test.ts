import { describe, expect, it } from 'vitest';
import { qualityFromAddress, readLook, realtimeShadows, shadowMapSize, STUDIO_EXPOSURE, TIERS, toneMappingFor } from './look';

describe('qualityFromAddress', () => {
  it('reads the tier the address asks for', () => {
    expect(qualityFromAddress('?quality=low')).toBe('low');
    expect(qualityFromAddress('?stage=on&quality=high')).toBe('high');
    expect(qualityFromAddress('?quality=balanced')).toBe('balanced');
  });
  it('ignores an unknown value or none', () => {
    expect(qualityFromAddress('?quality=ultra')).toBeNull();
    expect(qualityFromAddress('')).toBeNull();
  });
});

describe('tiers', () => {
  it('only the low tier turns antialiasing off and tints the selection', () => {
    expect(TIERS.low.antialias).toBe(false);
    expect(TIERS.low.selection).toBe('tint');
    expect(TIERS.balanced.antialias && TIERS.high.antialias).toBe(true);
    expect(TIERS.balanced.outlineScale).toBe(0.5);
    expect(TIERS.high.outlineScale).toBe(0.5);
  });
  it('the cheaper the tier, the lower the pixel ratio and the frame cap', () => {
    expect(TIERS.high.dprMax).toBeGreaterThan(TIERS.balanced.dprMax);
    expect(TIERS.balanced.dprMin).toBeGreaterThan(TIERS.low.dprMin);
    expect(TIERS.high.frameCap).toBeNull();
    expect(TIERS.balanced.frameCap).toBe(60);
    expect(TIERS.low.shadowHz).toBe(30);
  });
});

describe('shadows', () => {
  it('sizes the map by tier', () => {
    expect(shadowMapSize('low')).toBe(1024);
    expect(shadowMapSize('balanced')).toBe(1024);
    expect(shadowMapSize('high')).toBe(2048);
  });
  it('turns realtime shadows off for a lightmapped game scene on low', () => {
    expect(realtimeShadows(true, 'low', 'game', true)).toBe(false);
    expect(realtimeShadows(true, 'low', 'game', false)).toBe(true);
    expect(realtimeShadows(true, 'low', 'studio', true)).toBe(true);
    expect(realtimeShadows(true, 'balanced', 'game', true)).toBe(true);
    expect(realtimeShadows(false, 'high', 'game', false)).toBe(false);
  });
});

describe('readLook', () => {
  it('accepts the two looks and defaults to game', () => {
    expect(readLook('studio')).toBe('studio');
    expect(readLook('game')).toBe('game');
    expect(readLook('analysis')).toBe('game');
    expect(readLook(undefined, 'studio')).toBe('studio');
  });
});

describe('toneMappingFor', () => {
  it('uses Neutral at the studio exposure for the studio look', () => {
    expect(toneMappingFor('studio', null)).toEqual({ mapper: 'neutral', exposure: STUDIO_EXPOSURE });
  });
  it('follows the scene post settings in the game look', () => {
    expect(toneMappingFor('game', { tonemapping: 'aces', postExposure: 1 })).toEqual({ mapper: 'aces', exposure: 2 });
    expect(toneMappingFor('game', { tonemapping: 'none', postExposure: 0 })).toEqual({ mapper: 'neutral', exposure: 1 });
  });
  it('ignores the scene post settings in the studio look', () => {
    expect(toneMappingFor('studio', { tonemapping: 'aces', postExposure: 2 }).mapper).toBe('neutral');
  });
  it('is neutral at 1 for a game scene without post settings', () => {
    expect(toneMappingFor('game', null)).toEqual({ mapper: 'neutral', exposure: 1 });
  });
});
