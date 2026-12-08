import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useToast } from '../ui/Toast';
import { cn } from '../ui/cn';
import { CameraRig } from './CameraRig';
import { DemoScene } from './DemoScene';
import { LookRig } from './LookRig';
import { SceneLayer } from './SceneContent';
import { loadStudioContent } from '../studio/studioChunk';
import { STUDIO_EXPOSURE, TIERS } from '../viewer/core/look';
import { persistProfile, useQuality } from './quality';
import { QualityGovernor } from './qualityGovernor';
import { shadowsOn } from './lookState';
import { useStudio } from '../studio/studioStore';
import { DEFAULT_CAMERA, useStage } from './store';
import { reducedMotion, webglSupported } from './support';

// The studio (inspection and replay) loads only when a scene is opened in 3D.
const StudioContent = lazy(loadStudioContent);
// Debug toggles load only while the studio's Debug window is open.
const DebugEffects = lazy(() => import('../debug/DebugEffects'));

/** A session shorter than this many measured frames says nothing about the device and saves nothing on leaving. */
const MIN_FRAMES_TO_SAVE = 150;
/**
 * Shadow maps are drawn when something asked (`needsUpdate`), not every frame; the replay, the light
 * fitting and the display settings ask. PCFShadowMap is the soft one now (PCFSoftShadowMap is deprecated).
 */
const SHADOWS = { type: THREE.PCFShadowMap, autoUpdate: false };

/** Frame statistics for the Debug panel and the scene stats; only runs while something asked for them. */
function StatsReporter() {
  const window = useRef({ time: 0, frames: 0, max: 0 });
  const enabled = useStage((s) => s.statsEnabled);
  const invalidate = useThree((s) => s.invalidate);
  // While measured the canvas draws every frame, or the frame rate would read as the idle one.
  useEffect(() => {
    if (enabled) invalidate();
  }, [enabled, invalidate]);
  useFrame(({ gl }, delta) => {
    const state = useStage.getState();
    if (!state.statsEnabled) return;
    invalidate();
    const w = window.current;
    w.time += delta;
    w.frames += 1;
    w.max = Math.max(w.max, delta);
    if (w.time < 0.5) return;
    const info = gl.info;
    state.setStats({
      fps: w.frames / w.time,
      avgMs: (w.time / w.frames) * 1000,
      maxMs: w.max * 1000,
      calls: info.render.calls,
      triangles: info.render.triangles,
      lines: info.render.lines,
      points: info.render.points,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
    });
    w.time = 0;
    w.frames = 0;
    w.max = 0;
  });
  return null;
}

/**
 * Orbit, pan and zoom, listening on the view's StageSurface. Present only for views that asked for
 * free control and placed a surface. With idle orbit it turns slowly, stops the moment the user
 * touches it, and starts again four seconds after they let go. Shift + drag pans.
 */
function StageControls() {
  const surface = useStage((s) => s.surface);
  const control = useStage((s) => s.view.control);
  const idleOrbit = useStage((s) => s.view.idleOrbit ?? false);
  const zoom = useStage((s) => s.view.zoom ?? true);
  const controls = useRef<OrbitControlsImpl | null>(null);
  const timer = useRef<number | null>(null);
  const turning = idleOrbit && !reducedMotion();
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    if (controls.current) controls.current.autoRotate = turning;
    invalidate();
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [turning, invalidate]);

  if (control !== 'free' || !surface) return null;
  return (
    <OrbitControls
      ref={controls}
      makeDefault
      domElement={surface}
      enableDamping
      dampingFactor={0.08}
      enableZoom={zoom}
      maxPolarAngle={Math.PI * 0.495}
      autoRotate={turning}
      autoRotateSpeed={0.35}
      onStart={() => {
        if (timer.current) window.clearTimeout(timer.current);
        if (controls.current) controls.current.autoRotate = false;
      }}
      onEnd={() => {
        if (timer.current) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => {
          if (controls.current) controls.current.autoRotate = turning;
          invalidate();
        }, 4000);
      }}
    />
  );
}

/**
 * Measures frame times and lets the governor (qualityGovernor.ts) act on them: a sustained miss of the
 * frame budget gives up the pixel ratio, then shadows, then the outline, at once; what was learnt is
 * saved for the next visit (a tier the canvas could not change mid-session, or a step up after ten
 * minutes of headroom). The canvas draws on demand, so frames are measured only while something is
 * moving; the governor treats a pause between two frames as a pause, never as a slow frame. A tier
 * forced by the address or the Quality setting is still protected by the pixel-ratio and shadow steps
 * but is not saved: the device did not choose it.
 */
function QualityMonitor() {
  const invalidate = useThree((s) => s.invalidate);
  const dpr = useThree((s) => s.viewport.dpr);
  const tier = useQuality((s) => s.tier);
  const profile = useQuality((s) => s.profile);
  const learn = useQuality((s) => s.source === 'profile' || s.source === 'guess');
  const governor = useMemo(() => new QualityGovernor(tier, profile, Date.now()), [tier, profile]);

  // A new pixel ratio clears the canvas; draw it again.
  useEffect(() => {
    invalidate();
  }, [dpr, invalidate]);

  useFrame((_, delta) => {
    const event = governor.push(delta * 1000, performance.now(), () => shadowsOn(useStudio.getState().settings.shadows));
    if (!event) return;
    if (event.kind === 'down') {
      useQuality.getState().setRuntime(event.runtime);
      invalidate();
    }
    if (learn) persistProfile(governor.profile(Date.now()));
  });

  // Leaving the page is when most sessions end; keep what they measured.
  useEffect(() => {
    if (!learn) return;
    const save = () => {
      if (governor.measured >= MIN_FRAMES_TO_SAVE) persistProfile(governor.profile(Date.now()));
    };
    const onVisibility = () => {
      if (document.hidden) save();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', save);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', save);
    };
  }, [governor, learn]);

  return null;
}

function Content() {
  const content = useStage((s) => s.view.content);
  if (content === 'demo') return <DemoScene />;
  if (content === 'scene' || content === 'studio') {
    // One scene layer for both: going from a page's scene to the studio (or back) adds and removes only the studio's part,
    // never the scene. Keep this element in the same place in both cases so React keeps it.
    return (
      <>
        <SceneLayer />
        {content === 'studio' && (
          <Suspense fallback={null}>
            <StudioContent />
          </Suspense>
        )}
      </>
    );
  }
  return null;
}

/** Starting to draw again (leaving a page with no 3D) needs a first frame; `demand` waits for one to be asked for. */
function Wake({ active }: { active: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (active) invalidate();
  }, [active, invalidate]);
  return null;
}

/**
 * The one persistent WebGL canvas. It sits behind the whole app and is never unmounted while the app
 * is open. Views choose what it shows through `useStageView`, and pages show it through a
 * StageWindow.
 *
 * It draws on demand (`frameloop="demand"`): a frame is rendered when something changed and asked for
 * one, so a still scene costs nothing. Whatever animates keeps asking until it settles. Anything that
 * changes the picture outside React props must call `invalidate`.
 *
 * How much it draws and how sharply is the quality tier's (stage/quality.ts): the tier is chosen
 * before the canvas is created, since antialiasing cannot change afterwards.
 *
 * Without WebGL, or while the context is lost, a plain gradient takes its place and the rest of the
 * app carries on. The canvas is created the first time a view wants to draw, so a page that never
 * shows 3D spends no GPU work at all.
 */
export default function StageHost() {
  const status = useStage((s) => s.status);
  const content = useStage((s) => s.view.content);
  const dim = useStage((s) => s.pose.dim);
  const debugOn = useStage((s) => s.debugOpen && s.view.content === 'studio');
  const active = content !== 'none';
  const notify = useToast();
  const supported = useRef(webglSupported());
  const [started, setStarted] = useState(false);
  const tier = useQuality((s) => s.tier);
  const ceiling = useQuality((s) => s.runtime.dpr);
  // Antialiasing is chosen here, once: the quality setting can change it for the next visit but not for this canvas.
  const antialias = useRef(TIERS[useQuality.getState().canvasTier].antialias);

  useEffect(() => {
    if (active) setStarted(true);
  }, [active]);

  useEffect(() => {
    if (!supported.current) useStage.getState().setStatus('unsupported');
  }, []);

  return (
    <div aria-hidden="true" className={cn('pointer-events-none fixed inset-0 -z-10', active && status !== 'ok' && 'stage-fallback')}>
      {supported.current && started && (
        <div
          className={cn('absolute inset-0', status !== 'ok' && 'invisible', !active && 'transition-opacity duration-[600ms]')}
          // While drawing, the camera rig animates the opacity through --stage-dim. While paused it
          // cannot, so the store's value is used and CSS does the fade.
          style={{ opacity: active ? 'var(--stage-dim, 1)' : Math.min(dim, 0) }}
        >
          <Canvas
            frameloop={active ? 'demand' : 'never'}
            dpr={[TIERS[tier].dprMin, ceiling]}
            shadows={SHADOWS}
            camera={{ position: DEFAULT_CAMERA.position, fov: DEFAULT_CAMERA.fov, near: 0.1, far: 2000 }}
            gl={{ antialias: antialias.current, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false }}
            onCreated={({ gl, invalidate }) => {
              // Khronos PBR Neutral keeps base colours; LookRig sets the mapper and exposure for the look in force.
              gl.toneMapping = THREE.NeutralToneMapping;
              gl.toneMappingExposure = STUDIO_EXPOSURE;
              const element = gl.domElement;
              element.addEventListener('webglcontextlost', (event) => {
                event.preventDefault();
                useStage.getState().setStatus('lost');
                notify('The 3D view lost its graphics context and is restoring.', 'error');
              });
              element.addEventListener('webglcontextrestored', () => {
                useStage.getState().setStatus('ok');
                invalidate();
              });
            }}
          >
            <Wake active={active} />
            <QualityMonitor />
            <LookRig />
            <CameraRig />
            <StageControls />
            <Content />
            <StatsReporter />
            {debugOn && (
              <Suspense fallback={null}>
                <DebugEffects />
              </Suspense>
            )}
          </Canvas>
        </div>
      )}
    </div>
  );
}
