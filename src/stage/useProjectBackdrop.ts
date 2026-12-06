import { useEffect, useMemo, useState } from 'react';
import { sceneFilePath } from '../api/queries';
import type { ProjectDetail } from '../api/types';
import { useMediaQuery } from '../lib/useMediaQuery';
import { DEMO_POSE } from './DemoScene';
import { justClosed, useHandoff } from './handoff';
import { useQualityTier } from './quality';
import { idleView, useStage, type SceneRef, type StageView } from './store';
import { reducedMotion, webglSupported } from './support';
import { useStageView } from './useStageView';

/** Stage opacity once the backdrop is on screen: dim enough that a panel's text stays readable. */
export const BACKDROP_DIM = 0.5;
const FADE_MS = 900;
const BACKDROP_ID = 'backdrop';

/** Below this width pages render on the plain surface and the Stage stays asleep. */
const NARROW = '(max-width: 767px)';

/** Whether a backdrop is drawn at all: not on a narrow screen, not without WebGL, not while the context is lost. */
export function useBackdropAvailable(): boolean {
  const narrow = useMediaQuery(NARROW);
  const status = useStage((s) => s.status);
  return !narrow && webglSupported() && status !== 'unsupported';
}

/** The project's most recently updated scene whose current version is Ready, as the Stage loads it. */
function latestReadyScene(project: ProjectDetail): SceneRef | null {
  const ready = project.scenes.filter((s) => s.processingStatus === 'Ready' && s.latestHash);
  const latest = ready.sort((a, b) => b.updatedAtUtc.localeCompare(a.updatedAtUtc))[0];
  return latest ? { url: sceneFilePath(project.id, latest.sceneId, latest.latestHash), hash: latest.latestHash } : null;
}

/** What a backdrop shows: a scene version, the demo, or nothing yet (the project is still loading). */
type BackdropSource = { scene: SceneRef } | 'demo' | 'wait';

function useBackdrop(source: BackdropSource): void {
  const available = useBackdropAvailable();
  const tier = useQualityTier();
  // The lowest tier and anyone who asked for less motion get a still picture.
  const drift = tier !== 'low' && !reducedMotion();
  const wait = source === 'wait';
  const url = typeof source === 'object' ? source.scene.url : '';
  const hash = typeof source === 'object' ? source.scene.hash : '';
  // Arriving from the studio, the stage is already at full opacity and eases down to the backdrop's, instead of fading from nothing.
  const [fromStudio] = useState(justClosed);

  const view = useMemo<StageView>(() => {
    if (!available || wait) return idleView(BACKDROP_ID);
    // Dim 0 until the scene is built, then the effect below fades it in: while loading, nothing shows.
    const dim = fromStudio ? BACKDROP_DIM : 0;
    if (url) return { id: BACKDROP_ID, content: 'scene', scene: { url, hash }, dim, drift, control: 'rig', backdrop: true };
    return { id: BACKDROP_ID, content: 'demo', pose: DEMO_POSE, dim, drift, control: 'rig', backdrop: true };
  }, [available, wait, url, hash, drift, fromStudio]);
  useStageView(view);

  useEffect(() => {
    if (view.content === 'none') return;
    const apply = () => {
      const stage = useStage.getState();
      // While a recording opens, the stage is rising to full and the page is on its way out.
      if (stage.view.id !== BACKDROP_ID || useHandoff.getState().leaving) return;
      const ready = stage.view.content === 'demo' || (stage.view.scene !== undefined && stage.readyScene === stage.view.scene.url);
      const target = ready || fromStudio ? BACKDROP_DIM : 0;
      if (stage.pose.dim !== target) stage.setDim(target, FADE_MS);
    };
    apply();
    return useStage.subscribe(apply);
  }, [view, fromStudio]);
}

/**
 * Shows the project's latest uploaded scene, dimmed and slowly drifting, behind the page. A project
 * with no scene that is ready shows the demo instead; while the project loads, nothing shows.
 */
export function useProjectBackdrop(project: ProjectDetail | undefined): void {
  const scene = project ? latestReadyScene(project) : null;
  // The ref is rebuilt on every render; the view is keyed on its url and hash.
  useBackdrop(!project ? 'wait' : scene ? { scene } : 'demo');
}

/** The demo scene, dimmed, behind the page (the lobby and pages with no project of their own). */
export function useDemoBackdrop(): void {
  useBackdrop('demo');
}
