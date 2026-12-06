/**
 * How long the whole scene is shown before the camera flies in, how long that flight takes, and how
 * long the camera takes to settle on the whole scene (the glide runs inside the hold).
 */
export const INTRO_HOLD_MS = 600;
export const INTRO_FLY_MS = 1600;
export const INTRO_FRAME_MS = 500;

/** What the intro does to the studio; the page wires these to the playback clock and the camera. */
interface IntroActions {
  /** Stop the clock at the start of the recording. */
  pause: () => void;
  /** Glide to the whole scene in view over `durationMs`, framed for the window as it is now. */
  showScene: (durationMs: number) => void;
  /** Move to the framing of the focused camera; 0 cuts. */
  flyToCamera: (durationMs: number) => void;
  /** Start the recording. */
  play: () => void;
}

/**
 * Where the opening seeks to and whether the recording plays when it ends. The start is the intended one (a
 * `?t=` wins, else the share settings' start time), never the clock, which holds still until the intro plays.
 * "Replay intro" (`fromStart`) and Play on a shared link's welcome card (`gated`) always end in playing; an
 * owner's page opened with a `?t=` ends paused there, and any other opening plays.
 */
export function introPlan({ urlStart, shareStart, gated, fromStart }: { urlStart: number; shareStart: number; gated: boolean; fromStart: boolean }): {
  startTime: number;
  playAtEnd: boolean;
} {
  if (fromStart) return { startTime: 0, playAtEnd: true };
  return { startTime: urlStart > 0 ? urlStart : shareStart, playAtEnd: gated || urlStart <= 0 };
}

interface StartOptions {
  hasCameras: boolean;
  reduced: boolean;
  /** Wait at the overview for `go()` (a shared link's welcome card). */
  waitForGo?: boolean;
  /** The camera is already on the whole scene: skip the overview. */
  alreadyFramed?: boolean;
}

type IntroPhase = 'idle' | 'waiting' | 'overview' | 'flying' | 'done';

/**
 * The opening of a recording: paused at the start, the whole scene, a beat, then a flight to the
 * focused camera, and play. A small state machine on timers, with no React and no three.js so the
 * sequencing is tested on its own. Any input, or asking for less motion, goes straight to the end
 * state (camera at its framing, playing); a scene without cameras is framed and played.
 *
 * The page starts it once the scene and the replay are both ready, so the hold is only ever shown
 * over a finished scene. With `alreadyFramed` (the camera is on the whole scene already, as when a
 * recording opens from the project home) there is no overview: the flight starts at once.
 *
 * With `waitForGo` (the welcome card of a shared link) it stops at the overview, paused, until
 * `go()`; input does nothing meanwhile, and `go()` then runs the hold, the flight and play.
 */
export class Intro {
  phase: IntroPhase = 'idle';
  private timer: ReturnType<typeof setTimeout> | null = null;
  private optionsOnGo: StartOptions = { hasCameras: true, reduced: false };

  private readonly actions: IntroActions;
  private readonly onRunning: (running: boolean) => void;

  constructor(actions: IntroActions, onRunning: (running: boolean) => void) {
    this.actions = actions;
    this.onRunning = onRunning;
  }

  get running(): boolean {
    return this.phase === 'waiting' || this.phase === 'overview' || this.phase === 'flying';
  }

  start(options: StartOptions): void {
    this.cancel();
    this.actions.pause();
    if (options.waitForGo) {
      this.phase = 'waiting';
      this.onRunning(true);
      if (!options.alreadyFramed) this.actions.showScene(INTRO_FRAME_MS);
      this.optionsOnGo = options;
      return;
    }
    this.run(options);
  }

  /** Release a run started with `waitForGo`. Does nothing in any other phase. */
  go(): void {
    if (this.phase !== 'waiting') return;
    this.run(this.optionsOnGo);
  }

  private run({ hasCameras, reduced, alreadyFramed = false }: StartOptions): void {
    const wasRunning = this.running;
    if (!hasCameras) {
      if (!alreadyFramed) this.actions.showScene(INTRO_FRAME_MS);
      this.end(wasRunning);
      return;
    }
    if (reduced) {
      this.actions.flyToCamera(0);
      this.end(wasRunning);
      return;
    }
    if (alreadyFramed) {
      if (!wasRunning) this.onRunning(true);
      this.fly();
      return;
    }
    this.phase = 'overview';
    if (!wasRunning) this.onRunning(true);
    this.actions.showScene(INTRO_FRAME_MS);
    this.timer = setTimeout(() => this.fly(), INTRO_HOLD_MS);
  }

  private fly(): void {
    this.phase = 'flying';
    this.actions.flyToCamera(INTRO_FLY_MS);
    this.timer = setTimeout(() => this.finish(), INTRO_FLY_MS);
  }

  /** The end state reached without a flight. */
  private end(wasRunning: boolean): void {
    this.phase = 'done';
    if (wasRunning) this.onRunning(false);
    this.actions.play();
  }

  /** Jump to the end state. Does nothing when the intro is not running, or is waiting for `go()`. */
  skip(): void {
    if (!this.running || this.phase === 'waiting') return;
    this.clear();
    this.actions.flyToCamera(0);
    this.finish();
  }

  /** Leave without finishing: the page is going away, or a new run is about to start. */
  cancel(): void {
    const wasRunning = this.running;
    this.clear();
    this.phase = 'idle';
    if (wasRunning) this.onRunning(false);
  }

  private finish(): void {
    this.timer = null;
    this.phase = 'done';
    this.onRunning(false);
    this.actions.play();
  }

  private clear(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
