/**
 * The two knobs that decide how a scene is drawn: the LOOK (what it is lit and shaded like) and the
 * quality TIER (how much it costs). Both are plain values with pure helpers, so the rules can be
 * tested without a renderer. Which tier a device gets is decided in stage/quality.ts.
 *
 * Looks
 * - `game`: the scene as its Unity game drew it: the game's own sky, ambient light, fog, lights,
 *   baked lightmaps and tone mapping, read from the GLB's `MOODYBLUES_scene` extension. A GLB without
 *   the extension has nothing to read, so it is drawn with the `studio` look.
 * - `studio`: a neutral studio (environment panels, one key light, a charcoal gradient). Independent
 *   of the scene's own lighting, so geometry and colours can be judged.
 * The type is open for a later `analysis` look (heat maps, debug views).
 *
 * Tiers
 * - `high`: MSAA, pixel ratio 1 to 1.5, 2048 px shadow map, the selection outline through post-processing.
 * - `balanced`: MSAA, pixel ratio 0.85 to 1, 1024 px shadow map, the outline at half resolution, at most 60 frames a second.
 * - `low`: no antialiasing, pixel ratio 0.75 to 1, 1024 px shadow map (and none in a lightmapped game look, whose lightmaps
 *   already hold them), the selection as an emissive tint, shadows redrawn at most 30 times a second, at most 60 frames a second.
 */
export type Look = 'game' | 'studio';
export type QualityTier = 'low' | 'balanced' | 'high';

export const LOOKS: readonly Look[] = ['game', 'studio'];
export const DEFAULT_LOOK: Look = 'game';

/** A look read from stored or shared data; anything unknown is the default. */
export function readLook(raw: unknown, fallback: Look = DEFAULT_LOOK): Look {
  return raw === 'game' || raw === 'studio' ? raw : fallback;
}

/** What a tier costs and what it draws; the one table every part of the Stage reads. */
export interface TierSpec {
  /** Multisampling on the canvas. Only choosable when the canvas is created. */
  antialias: boolean;
  /** The pixel-ratio range; the adaptive step moves inside it. */
  dprMin: number;
  dprMax: number;
  /** Shadow map edge in texels. */
  shadowMap: number;
  /** How the selected object is marked: an outline pass, or a tint (no composer at all). */
  selection: 'outline' | 'tint';
  /** The outline's buffer size relative to the canvas. */
  outlineScale: number;
  /** The most often the shadow map is redrawn while things move, per second; null for every frame. */
  shadowHz: number | null;
  /** The most frames drawn per second while playing; null for the display's own rate. */
  frameCap: number | null;
}

export const TIERS: Record<QualityTier, TierSpec> = {
  high: { antialias: true, dprMin: 1, dprMax: 1.5, shadowMap: 2048, selection: 'outline', outlineScale: 0.5, shadowHz: null, frameCap: null },
  balanced: { antialias: true, dprMin: 0.85, dprMax: 1, shadowMap: 1024, selection: 'outline', outlineScale: 0.5, shadowHz: null, frameCap: 60 },
  low: { antialias: false, dprMin: 0.75, dprMax: 1, shadowMap: 1024, selection: 'tint', outlineScale: 0.5, shadowHz: 30, frameCap: 60 },
};

/** Best first; stepping a tier down or up moves along this list. */
export const TIER_ORDER: readonly QualityTier[] = ['high', 'balanced', 'low'];

/** A tier named in the address or in storage; anything else is null. */
export function readTier(raw: unknown): QualityTier | null {
  return raw === 'low' || raw === 'balanced' || raw === 'high' ? raw : null;
}

/** The tier `?quality=` asks for, or null. `search` is `location.search`. */
export function qualityFromAddress(search: string): QualityTier | null {
  return readTier(new URLSearchParams(search).get('quality'));
}

/** Shadow map edge in texels. */
export function shadowMapSize(tier: QualityTier): number {
  return TIERS[tier].shadowMap;
}

/** Whether realtime shadows are drawn: the user's setting, except a low-tier game scene that has lightmaps. */
export function realtimeShadows(setting: boolean, tier: QualityTier, look: Look, lightmapped: boolean): boolean {
  if (!setting) return false;
  return !(tier === 'low' && look === 'game' && lightmapped);
}

/** Exposure of the Studio look under Khronos PBR Neutral; about as bright as the ACES setting it replaced (1.05, and ACES at 0.77 equals Neutral at 1). */
export const STUDIO_EXPOSURE = 1.3;

export type ToneMapper = 'neutral' | 'aces';

/** The tone mapper and exposure a look uses; `post` is the scene's own post-processing, when the game look has it. */
export function toneMappingFor(look: Look, post: { tonemapping: 'none' | 'neutral' | 'aces'; postExposure: number } | null): { mapper: ToneMapper; exposure: number } {
  if (look === 'game' && post) return { mapper: post.tonemapping === 'aces' ? 'aces' : 'neutral', exposure: 2 ** post.postExposure };
  return { mapper: 'neutral', exposure: look === 'game' ? 1 : STUDIO_EXPOSURE };
}
