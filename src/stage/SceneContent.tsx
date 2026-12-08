import { useCallback, useEffect, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { buildBoundsTreesWhenIdle } from '../viewer/core/bvh';
import { FRAME_DIRECTION, framePose, visibleBox } from '../viewer/core/gltf';
import { planGround, sampleFloor, type GroundPlan } from '../viewer/core/floor';
import { Ground } from '../viewer/core/Ground';
import { lightEnabled } from '../viewer/core/lightRules';
import type { Look } from '../viewer/core/look';
import { warmUp } from '../viewer/core/warmup';
import { inspectScene } from '../inspector/inspection';
import { useStudio } from '../studio/studioStore';
import { acquireScene, cloneScene, gameSceneOf, isAbortError, type GameScene } from './sceneAssets';
import { captureRest } from './restPose';
import { REFRAME_MS, useDisplay } from './display';
import { holdsFraming, takeReframe } from './handoff';
import { LookLights } from './SceneLights';
import { applyGameSun, effectiveLook, lookFor, shadowsOnFor, useEffectiveLook, useShadowsOn } from './lookState';
import { currentQualityTier } from './quality';
import { useRedraw } from './redraw';
import { freezeFrame, type FreezeFrame } from './freezeFrame';
import { captureSnapshot } from './snapshotCapture';
import { keepsShown, reframeOnSwap } from './swap';
import { reducedMotion } from './support';
import { needsFraming, regionFill, useStage } from './store';

/** Where a loaded scene sits: its centre and size for lights and shadows, and how its floor is drawn. */
export interface SceneBounds {
  center: THREE.Vector3;
  radius: number;
  ground: GroundPlan;
}

function measureScene(root: THREE.Object3D): SceneBounds {
  const box = visibleBox(root);
  if (box.isEmpty()) {
    return { center: new THREE.Vector3(), radius: 10, ground: planGround({ floorY: 0, minY: 0, share: 0, radius: 10, center: { x: 0, z: 0 }, footprint: { x: 20, z: 20 } }) };
  }
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const radius = Math.max(sphere.radius, 0.5);
  const floor = sampleFloor(root, box, radius);
  const ground = planGround({ floorY: floor.floorY, share: floor.share, minY: box.min.y, radius, center: floor.center, footprint: floor.footprint });
  return { center: sphere.center, radius, ground };
}

/** Turn shadows on or off for every mesh under `root`. Display only; the scene data is unchanged. */
export function applyShadows(root: THREE.Object3D, on: boolean): void {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.castShadow === on && mesh.receiveShadow === on) return;
    mesh.castShadow = on;
    mesh.receiveShadow = on;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) if (m) m.needsUpdate = true;
  });
}

/**
 * Show or hide the lights the Unity scene exported. A visible light is paid for by every material,
 * so an invisible one is left out of the shaders altogether, yet stays in the graph for the inspector.
 * Lights the scene marks inactive stay off, and in the game look so do baked lights (their light is in
 * the lightmaps; see `lightEnabled`).
 */
export function applySceneLights(root: THREE.Object3D, on: boolean, look: Look): void {
  root.traverse((node) => {
    if ((node as THREE.Light).isLight) node.visible = lightEnabled(node, on, look);
  });
}

/**
 * What a scene needs before its first frame: the display settings that change which shaders it uses
 * (shadows, which lights are on, the game look's materials and the sun's shadow). `shadows` is the
 * user's Shadows setting; the tier and look can turn realtime shadows off. `game` is the game look's
 * data of the scene being prepared, which is not the one on the Stage yet while the backdrop swaps.
 */
export function prepareScene(root: THREE.Object3D, shadows: boolean, game: GameScene | null = useStage.getState().game): void {
  const look = lookFor(game);
  const on = shadowsOnFor(shadows, game);
  applyShadows(root, on);
  applySceneLights(root, useStudio.getState().settings.sceneLights, look);
  if (game && look === 'game') applyGameSun(root, game, on, look, currentQualityTier());
}

/** Resolves after the next frame, or 100 ms (a hidden tab draws none), whichever is first. */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(resolve, 100);
    requestAnimationFrame(() => {
      window.clearTimeout(timer);
      resolve();
    });
  });
}

/** An abort the layer did not cause (its own cleanup is the only thing that should abort a load) is retried this many times. */
const UNEXPECTED_ABORT_RETRIES = 1;
const DOWNLOADING = 'Downloading the scene';
/** A scene that was built while the Stage was dark (a new one, not the backdrop's) fades in over this long. */
const FADE_IN_MS = 500;

/**
 * The scene a backdrop leaves on screen while the next one is made: its display copy, the lease on its
 * master and what its raycast trees need stopping. Whoever takes it over must release all of it.
 */
interface Retired {
  url: string;
  sceneId: string | undefined;
  copy: THREE.Object3D | null;
  lease: (() => void) | null;
  stopTrees: (() => void) | null;
}

/** Removes a retired scene from the Stage and lets go of its master (which the cache may then free). */
function discardRetired(retired: Retired, scene: THREE.Scene): void {
  retired.stopTrees?.();
  if (retired.copy) {
    scene.remove(retired.copy);
    retired.copy.traverse((node) => (node as THREE.SkinnedMesh).skeleton?.dispose());
  }
  retired.lease?.();
}

/** What the Stage's view asks for now, in the terms `keepsShown` decides on. */
function nextView() {
  const view = useStage.getState().view;
  return { backdrop: view.backdrop, content: view.content, sceneUrl: view.scene?.url };
}

/** Flies the camera to the whole-scene framing of `root` as the part of the window in use asks for it. */
function frameOn(root: THREE.Object3D, url: string, fov: number, durationMs: number): void {
  const stage = useStage.getState();
  const fill = regionFill(window.innerWidth, window.innerHeight, stage.inset);
  const pose = framePose(root, fov, { direction: FRAME_DIRECTION, fill });
  if (!pose) return;
  stage.setCameraPose({ position: pose.position, target: pose.target }, durationMs);
  stage.setFramedKey(url, fill);
}

/**
 * The one scene layer, mounted while the Stage shows a scene (a page's preview or backdrop) or the
 * studio, and never remounted when one turns into the other. It loads a scene version through the
 * shared cache, makes its own display copy (`cloneScene(master)`, so the master is never touched),
 * builds its shaders and uploads its textures while it is still out of view, adds it, lights it,
 * lays its floor and frames the camera on it when it is new here. What differs between a preview and
 * the studio (shadows, scene lights, the grid) is applied to that same copy in place. A page with
 * the same scene version as the layer shows therefore never unloads or reloads it.
 *
 * A different version replaces it at once, except on a backdrop that already shows a scene: that scene
 * stays on screen, lit and drifting exactly as it was (its game look, lights, floor and lease all
 * kept), while the new one downloads, is prepared and warmed up out of view. When it is ready, one last
 * frame of the old scene is copied over the canvas (`freezeFrame`), the two are swapped underneath, and
 * that picture fades away over the live new scene. A new request while one is pending drops the pending
 * one and still holds the old; a view that is not a backdrop scene drops everything.
 *
 * Two effects with separate lifetimes: the first holds the shared master (keyed by the scene's URL and
 * the retry attempt only), the second builds and shows the copy.
 */
export function SceneLayer() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const attempt = useStage((s) => s.scene.attempt);
  const ref = useStage((s) => s.view.scene ?? null);
  const studio = useStage((s) => s.view.content === 'studio');
  const backdrop = useStage((s) => Boolean(s.view.backdrop));
  const settings = useStudio((s) => s.settings);
  const player = useStudio((s) => s.player);
  const look = useEffectiveLook();
  const shadows = useShadowsOn(studio ? settings.shadows : true);
  const { shadowsChanged } = useRedraw();
  const root = useDisplay((s) => s.root);
  const bounds = useDisplay((s) => s.bounds);
  const displayed = useDisplay((s) => s.url);
  // Tagged with what it was loaded for: after the URL changes, one render still holds the previous master.
  const [loaded, setLoaded] = useState<{ url: string; attempt: number; root: THREE.Object3D } | null>(null);
  const url = ref?.url;
  const hash = ref?.hash;
  // The backdrop's scene that is still on screen while the next is made, and the picture of it fading out.
  const retired = useRef<Retired | null>(null);
  const freeze = useRef<FreezeFrame | null>(null);
  const dropRetired = useCallback(() => {
    const old = retired.current;
    retired.current = null;
    if (old) discardRetired(old, scene);
  }, [scene]);

  // Nothing of the held scene or its fading picture outlives the layer.
  useEffect(
    () => () => {
      freeze.current?.end();
      freeze.current = null;
      dropRetired();
    },
    [dropRetired],
  );

  // The shared master: downloaded (or taken from the cache) once per URL and attempt.
  useEffect(() => {
    if (!url) return;
    const stage = useStage.getState();
    stage.setSceneState({ status: 'loading', error: null });
    stage.setLoading('scene', { label: DOWNLOADING, received: 0, total: null });
    // A scene that is not the backdrop's (a recording of another version) is shown only once it is built, and fades in framed.
    if (!stage.view.backdrop && stage.pose.dim !== 0) stage.setDim(0, 0);

    let alive = true;
    let lease: ReturnType<typeof acquireScene> | null = null;
    const load = (retriesLeft: number) => {
      const current = acquireScene(gl, url, (received, total) => useStage.getState().setLoading('scene', { label: DOWNLOADING, received, total }));
      lease = current;
      current.promise.then(
        (master) => {
          if (alive) setLoaded({ url, attempt, root: master });
        },
        (err: unknown) => {
          if (!alive) return;
          if (isAbortError(err) && retriesLeft > 0) {
            // Nothing in this effect aborted the load, so another view's cleanup did: start over.
            current.release();
            load(retriesLeft - 1);
            return;
          }
          useStage.getState().setSceneState({ status: 'error', error: err });
          useStage.getState().setLoading('scene', null);
        },
      );
    };
    load(UNEXPECTED_ABORT_RETRIES);

    return () => {
      alive = false;
      const held = lease;
      const shownHere = useDisplay.getState().url === url;
      if (keepsShown(url, shownHere, retired.current !== null, nextView())) {
        // The backdrop is moving on to another version: this master stays leased for as long as its copy is on screen.
        if (shownHere) retired.current = { url, sceneId: undefined, copy: null, lease: held ? () => held.release() : null, stopTrees: null };
        else held?.release();
      } else {
        held?.release();
        dropRetired();
        useStage.getState().setGame(null);
      }
      setLoaded(null);
      useStage.getState().setLoading('scene', null);
    };
  }, [url, attempt, gl, dropRetired]);

  const master = loaded && loaded.url === url && loaded.attempt === attempt ? loaded : null;

  // The display copy: made, prepared, warmed up, then added. Re-runs only for another scene version.
  useEffect(() => {
    if (!url || !master) return;
    const masterRoot = master.root;
    let alive = true;
    let mounted: THREE.Object3D | null = null;
    let stopTrees: (() => void) | null = null;
    const perspective = camera as THREE.PerspectiveCamera;
    const sceneId = useStage.getState().view.scene?.sceneId;

    const show = async () => {
      // The game look: shown through the scene's materials and backdrop. Set before the shaders are built,
      // and given a frame so the backdrop (fog, environment) exists when they are.
      const game = gameSceneOf(url);
      // Another scene is still on screen (a backdrop swapping versions): it keeps the Stage's game look, lights and
      // ambient light untouched until the swap, and this one is prepared against its own game data instead.
      if (retired.current) {
        game?.surface.setLook(lookFor(game), false);
      } else {
        useStage.getState().setGame(game);
        if (game) {
          game.surface.setLook(effectiveLook());
          await nextFrame();
          if (!alive) return;
        }
      }
      const copy = cloneScene(masterRoot);
      const rest = captureRest(copy);
      const inStudio = useStage.getState().view.content === 'studio';
      prepareScene(copy, inStudio ? useStudio.getState().settings.shadows : true, game);
      useStage.getState().setLoading('scene', { label: 'Preparing the scene', received: 0, total: null });
      await warmUp(gl, copy, perspective, scene, () => alive);
      if (!alive) return;

      // The swap, all in this task: the old scene's last frame is copied over the canvas, then the old scene is
      // replaced underneath and the Stage takes on the new one's game look.
      const old = retired.current;
      if (old) {
        retired.current = null;
        freeze.current?.end();
        freeze.current = reducedMotion() ? null : freezeFrame(gl, () => gl.render(scene, camera));
        discardRetired(old, scene);
        useStage.getState().setGame(game);
        game?.surface.setLook(effectiveLook());
      }
      scene.add(copy);
      mounted = copy;
      const measured = measureScene(copy);
      useStage.getState().setSceneRadius(measured.radius);
      const stage = useStage.getState();
      const fill = regionFill(window.innerWidth, window.innerHeight, stage.inset);
      // A recording opening from the project home keeps the camera where it is (already framed on this
      // version); a backdrop that follows the studio flies back to the whole-scene framing.
      const back = Boolean(stage.view.backdrop) && takeReframe();
      if (!holdsFraming(url)) {
        if (old) {
          // Another version of the same scene keeps the camera where it is; another scene is framed from there.
          if (back || reframeOnSwap(old.sceneId, sceneId)) frameOn(copy, url, perspective.fov, REFRAME_MS);
          else stage.setFramedKey(url);
        } else if (back || needsFraming(url, fill)) {
          frameOn(copy, url, perspective.fov, stage.view.backdrop ? REFRAME_MS : 0);
        }
      }
      if (!stage.summaries[url]) {
        const found = inspectScene(masterRoot);
        stage.setSummary({
          key: url,
          nodes: found.nodeCount,
          meshes: found.meshCount,
          materials: found.materials.length,
          textures: found.textures.length,
          triangles: found.triangleCount,
          vertices: found.vertexCount,
        });
      }
      useDisplay.setState({ url, root: copy, master: masterRoot, bounds: measured, rest });
      useStage.getState().setReadyScene(url);
      useStage.getState().setSceneState({ status: 'ready' });
      useStage.getState().setLoading('scene', null);
      // Built while dark: now it appears, already framed.
      if (!useStage.getState().view.backdrop && useStage.getState().pose.dim === 0) useStage.getState().setDim(useStage.getState().view.dim ?? 1, FADE_IN_MS);
      gl.shadowMap.needsUpdate = true;
      invalidate();
      freeze.current?.fade();
      // The raycast trees are built once the scene has had its first frame, in idle time; a click that comes sooner builds the one it needs.
      await nextFrame();
      if (alive) stopTrees = buildBoundsTreesWhenIdle(masterRoot);
    };
    show().catch((err: unknown) => {
      if (!alive) return;
      useStage.getState().setSceneState({ status: 'error', error: err });
      useStage.getState().setLoading('scene', null);
    });

    return () => {
      alive = false;
      if (keepsShown(url, mounted !== null, retired.current !== null, nextView())) {
        // Stays on screen (and its trees keep building) until the next scene replaces it; the display state is left as it is.
        if (mounted) retired.current = { url, sceneId, copy: mounted, lease: retired.current?.lease ?? null, stopTrees };
        invalidate();
        return;
      }
      stopTrees?.();
      if (mounted) {
        scene.remove(mounted);
        mounted.traverse((node) => (node as THREE.SkinnedMesh).skeleton?.dispose());
      }
      dropRetired();
      useStage.getState().setSceneRadius(0);
      useStage.getState().setReadyScene(null);
      useDisplay.setState({ url: null, root: null, master: null, bounds: null, rest: null });
      invalidate();
    };
  }, [url, master, gl, scene, camera, invalidate, dropRetired]);

  // The page behind the studio asking for the whole scene again (the browser's Back, or the studio's own after its fly-back): the same copy, no rebuild.
  useEffect(() => {
    if (!backdrop || !root || !url || displayed !== url || !takeReframe()) return;
    frameOn(root, url, (camera as THREE.PerspectiveCamera).fov, REFRAME_MS);
  }, [backdrop, root, url, displayed, camera]);

  // Display settings, applied to the copy in place. None of them change the scene's data.
  useEffect(() => {
    if (!root) return;
    applyShadows(root, shadows);
    shadowsChanged();
  }, [root, shadows, shadowsChanged]);

  // While a replay is attached it owns the lights (some are driven by the recording); see StudioContent.
  useEffect(() => {
    if (!root || player) return;
    applySceneLights(root, settings.sceneLights, look);
    shadowsChanged();
  }, [root, player, settings.sceneLights, look, shadowsChanged]);

  // The first time a version is shown anywhere, keep a picture of it for the lists (of the master, as exported: not while a replay moves things).
  // Not while a backdrop holds another scene: the picture would be of the wrong version.
  useEffect(() => {
    if (!root || !hash || displayed !== url) return;
    shadowsChanged();
    let alive = true;
    // Two frames later the scene has been drawn once, so the capture is not of a half-built view.
    requestAnimationFrame(() => requestAnimationFrame(() => alive && !useStudio.getState().player && void captureSnapshot(gl, scene, useDisplay.getState().master ?? root, hash)));
    return () => {
      alive = false;
    };
  }, [root, hash, displayed, url, gl, scene, shadowsChanged]);

  return (
    <>
      <LookLights root={root} bounds={bounds} shadows={shadows} />
      {bounds && (
        <Ground
          plan={bounds.ground}
          fadeDistance={Math.max(40, bounds.radius * 5)}
          cellSize={gridCell(bounds.radius)}
          grid={studio ? settings.grid : true}
          shadows={studio ? shadows : true}
        />
      )}
    </>
  );
}

/** A grid cell size that reads at the scene's scale: 1 m for a room, 10 m for a town. */
export function gridCell(radius: number): number {
  if (radius > 150) return 10;
  if (radius > 40) return 5;
  if (radius < 3) return 0.25;
  return 1;
}
