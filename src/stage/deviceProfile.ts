import { readTier, TIER_ORDER, TIERS, type QualityTier } from '../viewer/core/look';

/** The Quality setting: a tier of the user's choosing, or `auto` (this device's profile, or a guess). */
export type QualityPreference = 'auto' | QualityTier;

/** What decided the tier in force; only `profile` and `guess` are learnt from and saved. */
export type QualitySource = 'address' | 'setting' | 'profile' | 'guess';

/**
 * What this device can draw, remembered. A first visit guesses a quality tier from the GPU's name and
 * the machine's size; during playback the frame times are measured (see qualityGovernor.ts) and what
 * was learnt is saved here, so the next visit starts where this one ended. It is read before the canvas
 * is created, because antialiasing can only be chosen then.
 *
 * A profile belongs to one GPU on one screen: another monitor or a driver update starts from a guess
 * again. Everything here is pure (storage is passed in), so the rules are tested without a browser.
 */

/** Bump when the meaning of a stored profile changes; profiles of another version are not read. */
export const PROFILE_VERSION = 1;
const STORAGE_KEY = 'moodyblues.device.v1';
/** The most profiles kept (one per GPU and screen); the least recently updated go first. */
const MAX_PROFILES = 8;

export interface DeviceProfile {
  /** The tier the next visit starts at. */
  tier: QualityTier;
  /** The pixel-ratio ceiling to start at, inside the tier's range. */
  pixelRatio: number;
  /** False when playback needed shadows off to keep up. */
  shadows: boolean;
  /** The tier was raised on trust after steady headroom and has not yet proved itself. */
  trial: boolean;
  /** A tier a trial failed at: never tried up to again. */
  blocked: QualityTier | null;
  /** Frame times measured during playback, milliseconds. */
  medianMs: number;
  p95Ms: number;
  /** When it was last written, ms since the epoch. */
  updated: number;
}

export interface Machine {
  /** The unmasked GPU name, or an empty string when the browser hides it. */
  gpu: string;
  /** Logical CPU cores, when the browser says. */
  cores?: number;
  /** Approximate memory in GB (Chromium reports at most 8), when the browser says. */
  memoryGb?: number;
  phone: boolean;
}

// ---- The first-visit guess ---------------------------------------------------------------------

/** Software rasterisers: a browser with no usable GPU. */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i;
/** Older integrated and mobile GPUs the full pipeline is too much for. Intel Iris and Arc are not in the list. */
const WEAK = [
  /intel.*\b(?:hd|uhd)\s+graphics/i,
  /\bmali\b/i,
  /powervr/i,
  // Adreno 3xx to 5xx; the 6xx generation on is fast enough for Balanced.
  /adreno.*\b[345]\d\d\b/i,
];

/** Whether a GPU name is a software renderer or an older integrated or mobile part. */
export function isWeakGpu(name: string): boolean {
  return SOFTWARE.test(name) || WEAK.some((pattern) => pattern.test(name));
}

/**
 * The tier a device with no profile starts at. Software renderers, older integrated GPUs and phones
 * start at `low`; 4 or fewer cores, or 4 GB or less memory, at `balanced`; everything else at `high`.
 * A value the browser does not report counts for nothing.
 */
export function guessTier(machine: Machine): QualityTier {
  if (machine.phone || isWeakGpu(machine.gpu)) return 'low';
  if ((machine.cores !== undefined && machine.cores <= 4) || (machine.memoryGb !== undefined && machine.memoryGb <= 4)) return 'balanced';
  return 'high';
}

/** One step better, or null at the best tier. */
export function tierUp(tier: QualityTier): QualityTier | null {
  return TIER_ORDER[TIER_ORDER.indexOf(tier) - 1] ?? null;
}

/** One step cheaper, or null at the cheapest tier. */
export function tierDown(tier: QualityTier): QualityTier | null {
  return TIER_ORDER[TIER_ORDER.indexOf(tier) + 1] ?? null;
}

/** The profile a tier starts from before anything was measured. */
export function freshProfile(tier: QualityTier, now: number): DeviceProfile {
  return { tier, pixelRatio: TIERS[tier].dprMax, shadows: true, trial: false, blocked: null, medianMs: 0, p95Ms: 0, updated: now };
}

/**
 * Which tier to start at. `?quality=` wins (for testing), then the user's setting, then what this
 * device's profile learnt, then the guess.
 */
export function resolveTier(input: { address: QualityTier | null; preference: QualityPreference; profile: DeviceProfile | null; guess: QualityTier }): { tier: QualityTier; source: QualitySource } {
  if (input.address) return { tier: input.address, source: 'address' };
  if (input.preference !== 'auto') return { tier: input.preference, source: 'setting' };
  if (input.profile) return { tier: input.profile.tier, source: 'profile' };
  return { tier: input.guess, source: 'guess' };
}

// ---- Keys and storage --------------------------------------------------------------------------

export interface Screen {
  width: number;
  height: number;
  /** The display's own pixel ratio: a 4K panel at 2x costs more fill than the same size at 1x. */
  ratio: number;
}

/** The key a profile is stored under: GPU, screen and profile version. */
export function profileKey(gpu: string, screen: Screen): string {
  return `v${PROFILE_VERSION}|${gpu.trim().toLowerCase()}|${Math.round(screen.width)}x${Math.round(screen.height)}@${Math.round(screen.ratio * 100) / 100}`;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function readAll(storage: Store): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** A stored value checked field by field; a profile that does not hold together is dropped. */
function readProfile(raw: unknown): DeviceProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const tier = readTier(r.tier);
  if (!tier || !finite(r.pixelRatio) || typeof r.shadows !== 'boolean' || typeof r.trial !== 'boolean') return null;
  const blocked = r.blocked === null ? null : readTier(r.blocked);
  if (r.blocked !== null && !blocked) return null;
  const spec = TIERS[tier];
  return {
    tier,
    pixelRatio: Math.min(Math.max(r.pixelRatio, spec.dprMin), spec.dprMax),
    shadows: r.shadows,
    trial: r.trial,
    blocked,
    medianMs: finite(r.medianMs) ? r.medianMs : 0,
    p95Ms: finite(r.p95Ms) ? r.p95Ms : 0,
    updated: finite(r.updated) ? r.updated : 0,
  };
}

/** The profile saved for this GPU and screen, or null. */
export function loadProfile(storage: Store, key: string): DeviceProfile | null {
  return readProfile(readAll(storage)[key]);
}

/** Saves the profile for a key, keeping the most recent few. Failing to store is not an error: the device is just guessed again. */
export function saveProfile(storage: Store, key: string, profile: DeviceProfile): void {
  const all = readAll(storage);
  all[key] = profile;
  const keys = Object.keys(all);
  if (keys.length > MAX_PROFILES) {
    const age = (k: string) => readProfile(all[k])?.updated ?? 0;
    keys.sort((a, b) => age(a) - age(b));
    for (const old of keys.slice(0, keys.length - MAX_PROFILES)) delete all[old];
  }
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    /* not remembered */
  }
}

/** Forgets every saved profile ("Reset performance profile"). */
export function clearProfiles(storage: Store): void {
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    /* nothing to forget */
  }
}
