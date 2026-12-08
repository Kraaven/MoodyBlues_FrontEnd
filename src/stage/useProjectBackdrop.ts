import { useEffect, useMemo, useRef, useState } from 'react';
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
  return latest ? { url: sceneFilePath(project.id, latest.sceneId, latest.latestHash), hash: latest.latestHash, sceneId: latest.sceneId } : null;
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
  const sceneId = typeof source === 'object' ? source.scene.sceneId : undefined;
  // Arriving from the studio, the stage is already at full opacity and eases down to the backdrop's, instead of fading from nothing.
  const [fromStudio] = useState(justClosed);
  // The opacity the backdrop has settled at. A view for another scene starts from it, so choosing another version
  // never dims the scene that stays on screen while the new one is made.
  const settled = useRef(fromStudio ? BACKDROP_DIM : 0);

  const view = useMemo<StageView>(() => {
    if (!available || wait) return idleView(BACKDROP_ID);
    // Dim 0 until the scene is built, then the effect below fades it in: while loading, nothing shows.
    const dim = settled.current;
    if (url) return { id: BACKDROP_ID, content: 'scene', scene: { url, hash, sceneId }, dim, drift, control: 'rig', backdrop: true };
    return { id: BACKDROP_ID, content: 'demo', pose: DEMO_POSE, dim, drift, control: 'rig', backdrop: true };
  }, [available, wait, url, hash, sceneId, drift]);
  useStageView(view);

  useEffect(() => {
    if (view.content === 'none') return;
    const apply = () => {
      const stage = useStage.getState();
      // While a recording opens, the stage is rising to full and the page is on its way out.
      if (stage.view.id !== BACKDROP_ID || useHandoff.getState().leaving) return;
      // A scene on screen counts even when it is the one before: the backdrop holds it until the chosen version is ready.
      const ready = stage.view.content === 'demo' || stage.readyScene !== null;
      const target = ready || fromStudio ? BACKDROP_DIM : 0;
      settled.current = target;
      if (stage.pose.dim !== target) stage.setDim(target, FADE_MS);
    };
    apply();
    return useStage.subscribe(apply);
  }, [view, fromStudio]);
}

/**
 * Shows `selected` (the scene version the page picked), dimmed and slowly drifting, behind the page.
 * With none picked it shows the project's latest ready scene, and a project with no scene that is
 * ready shows the demo; while the project loads, nothing shows. Choosing another version leaves the
 * one on screen in place until the new one is ready, then crossfades (see SceneLayer).
 */
export function useProjectBackdrop(project: ProjectDetail | undefined, selected: SceneRef | null): void {
  const scene = project ? (selected ?? latestReadyScene(project)) : null;
  // The ref is rebuilt on every render; the view is keyed on its url and hash.
  useBackdrop(!project ? 'wait' : scene ? { scene } : 'demo');
}

/** The demo scene, dimmed, behind the page (the lobby and pages with no project of their own). */
export function useDemoBackdrop(): void {
  useBackdrop('demo');
}
