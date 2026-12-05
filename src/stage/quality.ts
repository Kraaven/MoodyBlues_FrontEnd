import { create } from 'zustand';
import { isPhoneLayout } from '../lib/usePhoneLayout';
import { qualityFromAddress, readTier, TIERS, type QualityTier, type TierSpec } from '../viewer/core/look';
import {
  clearProfiles,
  guessTier,
  loadProfile,
  profileKey,
  resolveTier,
  saveProfile,
  type DeviceProfile,
  type Machine,
  type QualityPreference,
  type QualitySource,
} from './deviceProfile';
import { startRuntime, type Runtime } from './qualityGovernor';
import { gpuName } from './support';

/**
 * The quality in force: which tier the Stage draws with and what the frame-time governor has given up
 * on top of it. The tier is chosen once, before the canvas exists, because antialiasing cannot change
 * afterwards (see deviceProfile.ts for how); the Quality setting can still change everything else
 * while the page is open, and antialiasing follows on the next visit.
 */

const PREFERENCE_KEY = 'moodyblues.quality.v1';

function readPreference(): QualityPreference {
  try {
    return readTier(localStorage.getItem(PREFERENCE_KEY)) ?? 'auto';
  } catch {
    return 'auto';
  }
}

function machine(): Machine {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return { gpu: gpuName(), cores: nav.hardwareConcurrency || undefined, memoryGb: nav.deviceMemory, phone: isPhoneLayout() };
}

/** The key this GPU and screen are remembered under. */
function deviceKey(): string {
  return profileKey(gpuName(), { width: screen.width, height: screen.height, ratio: window.devicePixelRatio });
}

interface QualityState {
  /** The setting: Auto or a tier. */
  preference: QualityPreference;
  /** What decided the tier now in force. */
  source: QualitySource;
  /** The tier everything but antialiasing follows; the setting can change it while the page is open. */
  tier: QualityTier;
  /** The tier the canvas was created with: its antialiasing cannot change until the next visit. */
  canvasTier: QualityTier;
  /** What the governor has given up so far. */
  runtime: Runtime;
  /** What this device had saved when the page opened. */
  profile: DeviceProfile | null;
  /** The profile as last saved by this session. */
  saved: DeviceProfile | null;
  setPreference: (preference: QualityPreference) => void;
  setRuntime: (runtime: Runtime) => void;
  setSaved: (profile: DeviceProfile) => void;
  /** Forgets what this browser learnt about the device; the next visit guesses again. */
  resetProfile: () => void;
}

/** What the setting would pick if the address did not: the user's tier, else the profile's, else the guess. */
function pick(preference: QualityPreference, profile: DeviceProfile | null) {
  return resolveTier({ address: qualityFromAddress(window.location.search), preference, profile, guess: guessTier(machine()) });
}

type QualityData = Omit<QualityState, 'setPreference' | 'setRuntime' | 'setSaved' | 'resetProfile'>;

function initial(): QualityData {
  const profile = loadProfile(localStorage, deviceKey());
  const preference = readPreference();
  const { tier, source } = pick(preference, profile);
  return {
    preference,
    source,
    tier,
    canvasTier: tier,
    runtime: startRuntime(tier, profile?.tier === tier ? profile : null),
    profile,
    saved: null,
  };
}

export const useQuality = create<QualityState>((set, get) => ({
  ...initial(),
  setPreference: (preference) => {
    try {
      if (preference === 'auto') localStorage.removeItem(PREFERENCE_KEY);
      else localStorage.setItem(PREFERENCE_KEY, preference);
    } catch {
      /* not remembered */
    }
    const { profile } = get();
    const { tier, source } = pick(preference, profile);
    // A new tier starts from its own ceilings; the profile's apply only to the tier it was learnt at.
    set({ preference, source, tier, runtime: startRuntime(tier, profile?.tier === tier ? profile : null) });
  },
  setRuntime: (runtime) => set({ runtime }),
  setSaved: (saved) => set({ saved }),
  resetProfile: () => {
    clearProfiles(localStorage);
    const { preference } = get();
    set({ profile: null, saved: null, ...pickFresh(preference) });
  },
}));

function pickFresh(preference: QualityPreference) {
  const { tier, source } = pick(preference, null);
  return { source, tier, runtime: startRuntime(tier, null) };
}

/** Saves what the governor learnt for this device. */
export function persistProfile(profile: DeviceProfile): void {
  saveProfile(localStorage, deviceKey(), profile);
  useQuality.getState().setSaved(profile);
}

/** The tier now in force, read outside React. */
export function currentQualityTier(): QualityTier {
  return useQuality.getState().tier;
}

export function useQualityTier(): QualityTier {
  return useQuality((s) => s.tier);
}

/** The tier's table row with the governor's pixel-ratio ceiling and selection applied. */
export function effectiveSpec(tier: QualityTier, runtime: Runtime): TierSpec {
  const spec = TIERS[tier];
  return { ...spec, dprMax: runtime.dpr, selection: runtime.selection };
}
