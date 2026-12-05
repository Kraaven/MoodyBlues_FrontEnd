import { describe, expect, it } from 'vitest';
import { TIERS } from '../viewer/core/look';
import {
  clearProfiles,
  freshProfile,
  guessTier,
  isWeakGpu,
  loadProfile,
  profileKey,
  PROFILE_VERSION,
  resolveTier,
  saveProfile,
  tierDown,
  tierUp,
  type DeviceProfile,
  type Machine,
} from './deviceProfile';

const strong: Machine = { gpu: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)', cores: 12, memoryGb: 8, phone: false };

describe('isWeakGpu', () => {
  it.each([
    'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
    'llvmpipe (LLVM 15.0.7, 256 bits)',
    'Microsoft Basic Render Driver',
    'ANGLE (Intel, Intel(R) HD Graphics 4000 Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'Mesa Intel(R) UHD Graphics 630 (CFL GT2)',
    'Mali-G52 MC2',
    'Mali-T860',
    'Adreno (TM) 530',
    'Adreno (TM) 405',
    'PowerVR Rogue GE8320',
  ])('treats %s as weak', (name) => {
    expect(isWeakGpu(name)).toBe(true);
  });

  it.each([
    strong.gpu,
    'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)',
    'ANGLE (AMD, AMD Radeon RX 6600 Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'Adreno (TM) 740',
    'Adreno (TM) 650',
    '',
  ])('does not treat %s as weak', (name) => {
    expect(isWeakGpu(name)).toBe(false);
  });
});

describe('guessTier', () => {
  it('puts software renderers and older integrated GPUs on low, whatever the machine', () => {
    expect(guessTier({ ...strong, gpu: 'llvmpipe (LLVM 15.0.7, 256 bits)' })).toBe('low');
    expect(guessTier({ ...strong, gpu: 'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)' })).toBe('low');
  });
  it('puts phones on low', () => {
    expect(guessTier({ ...strong, phone: true })).toBe('low');
  });
  it('puts 4 or fewer cores, or 4 GB or less, on balanced', () => {
    expect(guessTier({ ...strong, cores: 4 })).toBe('balanced');
    expect(guessTier({ ...strong, cores: 2 })).toBe('balanced');
    expect(guessTier({ ...strong, memoryGb: 4 })).toBe('balanced');
    expect(guessTier({ ...strong, memoryGb: 2 })).toBe('balanced');
  });
  it('puts everything else on high', () => {
    expect(guessTier(strong)).toBe('high');
    expect(guessTier({ ...strong, cores: 6, memoryGb: 8 })).toBe('high');
  });
  it('ignores what the browser does not report', () => {
    expect(guessTier({ gpu: '', phone: false })).toBe('high');
  });
});

describe('tier steps', () => {
  it('moves along high, balanced, low', () => {
    expect(tierDown('high')).toBe('balanced');
    expect(tierDown('balanced')).toBe('low');
    expect(tierDown('low')).toBeNull();
    expect(tierUp('low')).toBe('balanced');
    expect(tierUp('balanced')).toBe('high');
    expect(tierUp('high')).toBeNull();
  });
});

describe('resolveTier', () => {
  const profile = freshProfile('balanced', 1);
  it('lets the address win, then the setting, then the profile, then the guess', () => {
    expect(resolveTier({ address: 'low', preference: 'high', profile, guess: 'high' })).toEqual({ tier: 'low', source: 'address' });
    expect(resolveTier({ address: null, preference: 'high', profile, guess: 'low' })).toEqual({ tier: 'high', source: 'setting' });
    expect(resolveTier({ address: null, preference: 'auto', profile, guess: 'low' })).toEqual({ tier: 'balanced', source: 'profile' });
    expect(resolveTier({ address: null, preference: 'auto', profile: null, guess: 'low' })).toEqual({ tier: 'low', source: 'guess' });
  });
});

class MemoryStorage {
  data = new Map<string, string>();
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
}

describe('device profile storage', () => {
  const screen = { width: 1920, height: 1080, ratio: 1 };
  const key = profileKey('NVIDIA GeForce', screen);
  const profile: DeviceProfile = { tier: 'balanced', pixelRatio: 0.85, shadows: false, trial: false, blocked: 'high', medianMs: 17.2, p95Ms: 21, updated: 1000 };

  it('saves and loads a profile under its key', () => {
    const storage = new MemoryStorage();
    expect(loadProfile(storage, key)).toBeNull();
    saveProfile(storage, key, profile);
    expect(loadProfile(storage, key)).toEqual(profile);
  });

  it('keys by GPU, screen size, pixel ratio and version', () => {
    expect(profileKey('NVIDIA GeForce', screen)).toBe(key);
    expect(profileKey('  nvidia geforce ', screen)).toBe(key);
    expect(profileKey('Intel UHD', screen)).not.toBe(key);
    expect(profileKey('NVIDIA GeForce', { ...screen, width: 2560 })).not.toBe(key);
    expect(profileKey('NVIDIA GeForce', { ...screen, ratio: 2 })).not.toBe(key);
    expect(key).toContain(`v${PROFILE_VERSION}`);
    const storage = new MemoryStorage();
    saveProfile(storage, key, profile);
    expect(loadProfile(storage, profileKey('NVIDIA GeForce', { ...screen, height: 1440 }))).toBeNull();
    expect(loadProfile(storage, key.replace(`v${PROFILE_VERSION}`, `v${PROFILE_VERSION + 1}`))).toBeNull();
  });

  it('keeps one profile per device next to each other', () => {
    const storage = new MemoryStorage();
    const other = profileKey('Intel UHD', screen);
    saveProfile(storage, key, profile);
    saveProfile(storage, other, { ...profile, tier: 'low', pixelRatio: 0.75 });
    expect(loadProfile(storage, key)?.tier).toBe('balanced');
    expect(loadProfile(storage, other)?.tier).toBe('low');
  });

  it('keeps only the most recent profiles', () => {
    const storage = new MemoryStorage();
    for (let i = 0; i < 12; i++) saveProfile(storage, `k${i}`, { ...profile, updated: i + 1 });
    expect(loadProfile(storage, 'k0')).toBeNull();
    expect(loadProfile(storage, 'k3')).toBeNull();
    expect(loadProfile(storage, 'k4')).not.toBeNull();
    expect(loadProfile(storage, 'k11')).not.toBeNull();
  });

  it('clamps a stored pixel ratio into its tier and rejects damaged entries', () => {
    const storage = new MemoryStorage();
    storage.setItem('moodyblues.device.v1', JSON.stringify({ a: { ...profile, tier: 'low', pixelRatio: 9 }, b: { tier: 'ultra' }, c: 'nonsense', d: { ...profile, blocked: 'x' } }));
    expect(loadProfile(storage, 'a')?.pixelRatio).toBe(TIERS.low.dprMax);
    expect(loadProfile(storage, 'b')).toBeNull();
    expect(loadProfile(storage, 'c')).toBeNull();
    expect(loadProfile(storage, 'd')).toBeNull();
    storage.setItem('moodyblues.device.v1', 'not json');
    expect(loadProfile(storage, 'a')).toBeNull();
  });

  it('forgets everything on reset', () => {
    const storage = new MemoryStorage();
    saveProfile(storage, key, profile);
    clearProfiles(storage);
    expect(loadProfile(storage, key)).toBeNull();
  });

  it('survives storage that refuses writes', () => {
    const storage = { getItem: () => null, setItem: () => { throw new Error('full'); }, removeItem: () => undefined };
    expect(() => saveProfile(storage, key, profile)).not.toThrow();
  });
});
