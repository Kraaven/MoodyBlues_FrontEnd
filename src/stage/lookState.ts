import { useStudio } from '../studio/studioStore';
import * as THREE from 'three';
import { findSunLight, lightEnabled } from '../viewer/core/lightRules';
import { realtimeShadows, shadowMapSize, type Look, type QualityTier } from '../viewer/core/look';
import type { GameScene } from './sceneAssets';
import { currentQualityTier, useQuality, useQualityTier } from './quality';
import { useStage } from './store';

/**
 * Which look and quality tier the Stage is drawing with, as the rest of the app should ask for them.
 * The look is the user's choice, except that a scene without game lighting data has nothing to draw
 * the game look from and is shown in the studio look. The tier is the Stage's quality (stage/quality.ts).
 */

/** The look in force: the chosen one when the scene on screen has game data, else the studio. */
export function effectiveLook(): Look {
  return lookFor(useStage.getState().game);
}

/** The look a scene would be shown in: the chosen one when it has game data, else the studio. */
export function lookFor(game: GameScene | null): Look {
  return game ? useStudio.getState().settings.look : 'studio';
}

export function useEffectiveLook(): Look {
  const look = useStudio((s) => s.settings.look);
  const hasGame = useStage((s) => s.game !== null);
  return hasGame ? look : 'studio';
}

/**
 * Whether realtime shadows are on, given the user's Shadows setting (see `realtimeShadows`). The
 * frame-time governor can turn them off too, when playback could not keep up with them.
 */
export function shadowsOn(setting: boolean): boolean {
  return shadowsOnFor(setting, useStage.getState().game);
}

/** {@link shadowsOn} for a scene that is not (yet) the one on screen. */
export function shadowsOnFor(setting: boolean, game: GameScene | null): boolean {
  return realtimeShadows(setting && useQuality.getState().runtime.shadows, currentQualityTier(), lookFor(game), game?.surface.lightmapped ?? false);
}

/** The hook form of {@link shadowsOn}. */
export function useShadowsOn(setting: boolean): boolean {
  const tier = useQualityTier();
  const allowed = useQuality((s) => s.runtime.shadows);
  const look = useEffectiveLook();
  const lightmapped = useStage((s) => s.game?.surface.lightmapped ?? false);
  return realtimeShadows(setting && allowed, tier, look, lightmapped);
}

/** Shadow settings the sun of a game scene needs before its first frame (so the shader is built with them). */
export function applyGameSun(root: THREE.Object3D, game: GameScene, shadows: boolean, look: Look, tier: QualityTier): void {
  const sun = findSunLight(root, game.moody.scene.sun);
  if (!sun) return;
  sun.castShadow = shadows && lightEnabled(sun, true, look);
  sun.shadow.mapSize.set(shadowMapSize(tier), shadowMapSize(tier));
}

