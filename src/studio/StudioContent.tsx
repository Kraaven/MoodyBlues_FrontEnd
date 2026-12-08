import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { FRAME_DIRECTION, framePose } from '../viewer/core/gltf';
import { TIERS, toneMappingFor } from '../viewer/core/look';
import { SelectionOutline } from '../viewer/core/SelectionOutline';
import { SelectionTint } from '../viewer/core/SelectionTint';
import { ReplayPlayer } from '../viewer/replay/ReplayPlayer';
import { useReplayBinding } from './binding';
import { REFRAME_MS, useDisplay } from '../stage/display';
import { restoreRest, type RestPose } from '../stage/restPose';
import { effectiveLook, useEffectiveLook } from '../stage/lookState';
import { FrameCap, ShadowScheduler } from '../stage/pacing';
import { useQuality } from '../stage/quality';
import { reducedMotion } from '../stage/support';
import { useRedraw } from '../stage/redraw';
import { regionFill, useStage } from '../stage/store';
import { CameraGizmos } from './CameraGizmos';
import { gizmoDepth, listCameras } from './cameras';
import { holdsFraming, releaseEntry, useHandoff } from '../stage/handoff';
import { Intro, introPlan } from './intro';
import { resolveCameraTarget } from '../share/shareSettings';
import { useStudio } from './studioStore';
import { useViewRig } from './viewRig/useViewRig';

function effectivelyVisible(node: THREE.Object3D): boolean {
  for (let n: THREE.Object3D | null = node; n; n = n.parent) if (!n.visible) return false;
  return true;
}

/** The node a click means: the nearest GameObject that has an ObjectID, else what was hit. */
function gameObjectOf(node: THREE.Object3D, root: THREE.Object3D): THREE.Object3D {
  for (let n: THREE.Object3D | null = node; n && n !== root; n = n.parent) if (typeof n.userData?.objectId === 'number') return n;
  return node;
}

/** A replay that has let go of the scene but whose changes are still on screen (the camera is still flying away). */
let detaching: { timer: number; finish: () => void } | null = null;

/** Finishes a waiting detach now (a new replay, or the scene, is about to take the copy over). */
function finishDetach(): void {
  if (!detaching) return;
  window.clearTimeout(detaching.timer);
  const { finish } = detaching;
  detaching = null;
  finish();
}

/**
 * Lets go of a replay: its clones are removed and every node of the display copy goes back to its rest
 * state, after `delayMs` (the camera is still flying back to the whole scene, and the replay's last
 * state stays on screen until it lands).
 */
function detachReplay(player: ReplayPlayer, rest: RestPose | null, delayMs: number, done: () => void): void {
  const finish = () => {
    player.dispose();
    if (rest) restoreRest(rest);
    done();
  };
  finishDetach();
  if (delayMs <= 0) {
    finish();
    return;
  }
  detaching = {
    timer: window.setTimeout(() => {
      detaching = null;
      finish();
    }, delayMs),
    finish,
  };
}

/**
 * The studio's part of the Stage's canvas: it attaches to the scene layer's display copy (see
 * SceneLayer; the copy is never rebuilt for it) with the replay that drives it, the camera gizmos,
 * the selection, picking, pacing, the opening and the view rig. Without a replay it is the scene as
 * exported, for inspection. When the replay lets go, the copy is put back to its rest state.
 */
export default function StudioContent() {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const controls = useThree((s) => s.controls) as { target: THREE.Vector3 } | null;
  const ref = useStage((s) => s.view.scene ?? null);
  const surface = useStage((s) => s.surface);
  const replay = useReplayBinding((s) => s.replay);
  const playback = useReplayBinding((s) => s.playback);
  const settings = useStudio((s) => s.settings);
  const selected = useStudio((s) => s.selected);
  const frameAllRequest = useStudio((s) => s.frameAllRequest);
  const frameSelectedRequest = useStudio((s) => s.frameSelectedRequest);
  const focusCameraId = useStudio((s) => s.focusCameraId);
  const cameraMode = useStudio((s) => s.cameraMode);
  const introRequest = useStudio((s) => s.introRequest);
  const root = useDisplay((s) => s.root);
  const master = useDisplay((s) => s.master);
  const bounds = useDisplay((s) => s.bounds);
  const [player, setPlayer] = useState<ReplayPlayer | null>(null);
  const { redraw, shadowsChanged } = useRedraw();
  const look = useEffectiveLook();
  const tier = useQuality((s) => s.tier);
  const selection = useQuality((s) => s.runtime.selection);
  const spec = TIERS[tier];
  const mapper = toneMappingFor(look, useStage((s) => s.game?.moody.scene.post ?? null)).mapper;

  // The copy takes the replay (if any) and the studio's state; it is the same copy the page's preview showed, never rebuilt.
  useEffect(() => {
    if (!root || !master) return;
    finishDetach();
    const saved = useDisplay.getState().rest;
    const rest = saved?.nodes.has(root) ? saved : null;
    let created: ReplayPlayer | null = null;
    if (replay && playback) {
      created = new ReplayPlayer(root, replay);
      created.setSceneLights(useStudio.getState().settings.sceneLights, effectiveLook());
      playback.attach(created);
    }
    setPlayer(created);
    useStudio.getState().attach({ root, master, renderer: gl, player: created });
    return () => {
      useStudio.getState().attach(null);
      setPlayer(null);
      if (!created) return;
      playback?.attach(null);
      // Leaving for the project home flies the camera out first, so by now it has landed; the browser's Back has no such flight, and the page's
      // backdrop glides the camera to the whole scene: the replay's state stays on screen until that has landed too.
      const { chrome, reframe } = useHandoff.getState();
      const glide = chrome !== 'out' && reframe && !reducedMotion();
      detachReplay(created, rest, glide ? REFRAME_MS : 0, () => shadowsChanged());
    };
  }, [root, master, replay, playback, gl, shadowsChanged]);

  const cameras = useMemo(() => (root ? listCameras(root) : []), [root]);
  const cameraNodes = useRef(new Map<number, THREE.Object3D>());
  useEffect(() => {
    cameraNodes.current = new Map(cameras.map((c) => [c.id, c.node]));
  }, [cameras]);
  const cameraNode = useCallback((id: number) => player?.getObject(id) ?? cameraNodes.current.get(id), [player]);

  // Shadows are drawn when the replay says something moved (or a light, a setting or the view changed, which ask
  // through `shadowsChanged`), not on every frame; the tier may also cap how often, and how many frames a second.
  const pace = useMemo(() => ({ shadows: new ShadowScheduler(), frames: new FrameCap() }), []);
  useEffect(() => {
    pace.shadows.setLimit(spec.shadowHz);
    pace.frames.setRate(spec.frameCap);
  }, [pace, spec]);

  // The canvas draws on demand: a seek, a pause or a speed change while the clock is stopped needs a frame.
  useEffect(() => {
    if (!playback) return;
    const changed = () => shadowsChanged();
    const offState = playback.subscribeState(changed);
    const offSeek = playback.subscribeSeek(changed);
    return () => {
      offState();
      offSeek();
    };
  }, [playback, shadowsChanged]);

  // The scene layer applies the display settings to the copy; with a replay attached the lights are the replay's (some are driven by the recording).
  useEffect(() => {
    if (!player) return;
    player.setSceneLights(settings.sceneLights, look);
    shadowsChanged();
  }, [player, settings.sceneLights, look, shadowsChanged]);

  useEffect(() => {
    camera.fov = settings.fov;
    camera.updateProjectionMatrix();
    redraw();
  }, [camera, settings.fov, redraw]);

  // Advance the clock and keep the selection pointing at the right node. While the clock runs every
  // frame asks for the next one (at the tier's frame rate), and the shadows follow what moved.
  useFrame(({ gl: renderer, invalidate }, delta) => {
    const now = performance.now();
    pace.frames.drawn(now);
    const moved = playback?.advance(delta) ?? false;
    if (moved) pace.shadows.request();
    if (pace.shadows.take(now)) renderer.shadowMap.needsUpdate = true;
    if (playback?.playing || pace.shadows.waiting) pace.frames.request(now, () => invalidate(), requestAnimationFrame);
    const studio = useStudio.getState();
    if (player && studio.selectedId !== null) {
      studio.resolveSelected(player.getObject(studio.selectedId) ?? null);
    }
  });

  // The view of a focused camera (1st person, Follow) and of the followed selection. Registered after
  // the clock above, so it sees the objects where the replay just put them.
  const { introPose, followDistanceOf } = useViewRig({ root, replay, playback, cameraNode });
  const gizmoSize = useMemo(() => gizmoDepth(bounds?.radius ?? 10, focusCameraId !== null ? followDistanceOf(focusCameraId) : null), [bounds, focusCameraId, followDistanceOf]);

  // The gizmos mark which camera is focused, and the focused one is hidden while the view is through it.
  useEffect(() => {
    redraw();
  }, [focusCameraId, cameraMode, settings.cameraGizmos, redraw]);

  // Opening a recording (a shared link waits at the overview for the welcome card's Play): the whole scene, a beat, then a flight to where the opening camera's view starts, and play. Any
  // input, or asking for less motion, goes straight to the end. Runs for every recording opened, and again from the Viewpoint window.
  // It starts once the scene and the replay are both built (the camera holds its framing until then), so its hold is never spent loading.
  useEffect(() => {
    if (!player || !root || !bounds || !playback) return;
    const { introFromStart, introGate } = useStudio.getState();
    const gated = introGate === 'waiting' && !introFromStart;
    // The start is the intended one, not the clock; whether it plays at the end is decided with it.
    const { startTime, playAtEnd } = introPlan({ ...playback.opening, gated, fromStart: introFromStart });
    // The camera the recording opens on: a shared link's owner chose it (and how it is viewed), else the main camera.
    const { share, cameraMode } = useStudio.getState();
    const opening = share ? resolveCameraTarget(cameras, share.camera.target.value) : (cameras[0] ?? null);
    const mode = share ? share.camera.mode.value : cameraMode;
    const fov = () => useStudio.getState().settings.fov;
    const intro = new Intro(
      {
        pause: () => {
          playback.seek(startTime);
          playback.setPlaying(false);
          useStudio.getState().startOnCamera(opening?.id ?? null, mode);
        },
        showScene: (durationMs) => {
          // Framed now, with the studio's panels in place: the stage framed it when the scene arrived, possibly before they were.
          const fill = regionFill(window.innerWidth, window.innerHeight, useStage.getState().inset);
          const pose = framePose(root, fov(), { direction: FRAME_DIRECTION, fill });
          if (pose) useStage.getState().setCameraPose({ position: pose.position, target: pose.target, fov: fov() }, durationMs);
        },
        flyToCamera: (durationMs) => {
          const pose = opening ? introPose(opening.id, mode) : null;
          if (pose) useStage.getState().setCameraPose({ ...pose, fov: fov() }, durationMs);
          // The camera is the studio's own from here, and its controls come in.
          releaseEntry();
        },
        play: () => {
          releaseEntry();
          playback.setPlaying(playAtEnd);
        },
      },
      (running) => useStudio.getState().setIntroRunning(running),
    );
    const skip = () => intro.skip();
    surface?.addEventListener('pointerdown', skip);
    surface?.addEventListener('wheel', skip, { passive: true });
    window.addEventListener('keydown', skip);
    // Opening from the project home leaves the camera where the backdrop framed this version: no overview, straight to the flight.
    const alreadyFramed = ref !== null && holdsFraming(ref.url) && useStage.getState().framedKey === ref.url;
    intro.start({ hasCameras: opening !== null, reduced: reducedMotion(), waitForGo: gated, alreadyFramed });
    // Leaving for the project home takes the camera and the clock over.
    const unsubscribeLeave = useHandoff.subscribe((state, previous) => {
      if (state.chrome === 'out' && previous.chrome !== 'out') intro.cancel();
    });
    const unsubscribe = useStudio.subscribe((state, previous) => {
      if (previous.introGate === 'waiting' && state.introGate === 'open') intro.go();
    });
    return () => {
      unsubscribe();
      unsubscribeLeave();
      surface?.removeEventListener('pointerdown', skip);
      surface?.removeEventListener('wheel', skip);
      window.removeEventListener('keydown', skip);
      intro.cancel();
    };
    // A new recording, scene or request starts it; moving the camera or settings must not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player, root, bounds, playback, cameras, introRequest]);

  // Frame requests from the UI, flown by the camera rig. They end the camera focus, which would fight the move.
  useEffect(() => {
    if (frameAllRequest === 0 || !root) return;
    useStudio.getState().setFocusCamera(null);
    const pose = framePose(root, camera.fov, { direction: camera.position.clone().sub(controls?.target ?? new THREE.Vector3()) });
    if (pose) useStage.getState().setCameraPose({ position: pose.position, target: pose.target }, 700);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameAllRequest]);

  useEffect(() => {
    const node = useStudio.getState().selected;
    if (frameSelectedRequest === 0 || !node) return;
    useStudio.getState().setFocusCamera(null);
    const pose = framePose(node, camera.fov, { padding: 2.4, direction: camera.position.clone().sub(controls?.target ?? new THREE.Vector3()) });
    if (pose) useStage.getState().setCameraPose({ position: pose.position, target: pose.target }, 700);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameSelectedRequest]);

  // Click to select, on the view's surface. Hidden objects (inactive, deleted, templates) cannot be picked.
  useEffect(() => {
    if (!root || !surface) return;
    const canvas = gl.domElement;
    const raycaster = new THREE.Raycaster();
    // Bounds trees answer for the nearest hit of each mesh, which is all a click needs from it.
    raycaster.firstHitOnly = true;
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY };
    };
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
      down = null;
      const rect = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.intersectObject(root, true).find((h) => (h.object as THREE.Mesh).isMesh && effectivelyVisible(h.object));
      const studio = useStudio.getState();
      if (!hit) studio.select(null);
      else if (player) studio.selectId(player.objectIdOf(hit.object));
      else studio.select(gameObjectOf(hit.object, root));
    };
    surface.addEventListener('pointerdown', onDown);
    surface.addEventListener('pointerup', onUp);
    return () => {
      surface.removeEventListener('pointerdown', onDown);
      surface.removeEventListener('pointerup', onUp);
    };
  }, [root, player, surface, gl, camera]);

  if (!bounds) return null;
  return (
    <>
      {settings.cameraGizmos && cameras.length > 0 && <CameraGizmos cameras={cameras} focusId={focusCameraId} hiddenId={cameraMode === 'firstPerson' ? focusCameraId : null} depth={gizmoSize} />}
      {/* The outline pass renders the scene through a buffer every frame, so it exists only while something is selected, and never where the selection is a tint (the low tier, or once the governor gave the outline up). */}
      {selected && (selection === 'tint' ? <SelectionTint object={selected} /> : <SelectionOutline object={selected} mapper={mapper} resolutionScale={spec.outlineScale} />)}
    </>
  );
}
