import { describe, expect, it } from 'vitest';
import { TIERS } from '../viewer/core/look';
import { freshProfile, type DeviceProfile } from './deviceProfile';
import { EVAL_EVERY, GAP_MS, HEADROOM_SECONDS, QualityGovernor, SETTLE_FRAMES, startRuntime, stepDown, WINDOW, type GovernorEvent } from './qualityGovernor';

/** Feeds `count` frames of `ms` each; returns the events raised. */
function feed(governor: QualityGovernor, count: number, ms: number): GovernorEvent[] {
  const events: GovernorEvent[] = [];
  for (let i = 0; i < count; i++) {
    const event = governor.push(ms, 0);
    if (event) events.push(event);
  }
  return events;
}

/** Enough slow frames to fill the settle period and one evaluated window. */
const MISSING = SETTLE_FRAMES + WINDOW;

describe('stepDown', () => {
  it('gives up the pixel ratio, then shadows, then the outline, then nothing', () => {
    let runtime = startRuntime('high', null);
    expect(runtime).toEqual({ dpr: 1.5, shadows: true, selection: 'outline' });
    const rungs: string[] = [];
    for (let step = stepDown(runtime, TIERS.high); step; step = stepDown(runtime, TIERS.high)) {
      rungs.push(step.rung);
      runtime = step.runtime;
    }
    expect(rungs).toEqual(['pixelRatio', 'shadows', 'selection']);
    expect(runtime).toEqual({ dpr: 1, shadows: false, selection: 'tint' });
  });

  it('skips what a tier does not have', () => {
    // Low already tints the selection and a 0.75 floor is below its ceiling of 1.
    const runtime = startRuntime('low', null);
    expect(stepDown(runtime, TIERS.low)?.rung).toBe('pixelRatio');
    const floor = { dpr: 0.75, shadows: false, selection: 'tint' as const };
    expect(stepDown(floor, TIERS.low)).toBeNull();
  });

  it('does not spend the shadows rung when shadows are not drawn anyway', () => {
    const atFloor = { dpr: 0.75, shadows: true, selection: 'outline' as const };
    expect(stepDown(atFloor, TIERS.balanced, false)?.rung).toBe('selection');
    expect(stepDown({ ...atFloor, selection: 'tint' }, TIERS.low, false)).toBeNull();
    expect(stepDown(atFloor, TIERS.balanced, true)?.rung).toBe('shadows');
  });
});

describe('startRuntime', () => {
  it('starts at the tier’s ceilings, or where the profile left off', () => {
    expect(startRuntime('balanced', null)).toEqual({ dpr: 1, shadows: true, selection: 'outline' });
    const profile: DeviceProfile = { ...freshProfile('balanced', 0), pixelRatio: 0.85, shadows: false };
    expect(startRuntime('balanced', profile)).toEqual({ dpr: 0.85, shadows: false, selection: 'outline' });
  });
});

describe('stepping down', () => {
  it('does nothing while frames meet the budget', () => {
    const governor = new QualityGovernor('high', null, 0);
    expect(feed(governor, 2000, 16.7)).toEqual([]);
    expect(governor.runtime.dpr).toBe(1.5);
  });

  it('steps down at once on a sustained miss, one rung each time', () => {
    const governor = new QualityGovernor('high', null, 0);
    const first = feed(governor, MISSING, 40);
    expect(first).toEqual([{ kind: 'down', rung: 'pixelRatio', runtime: { dpr: 1, shadows: true, selection: 'outline' } }]);
    // The window starts over: the next judgement needs a full window again.
    expect(feed(governor, WINDOW - 1, 40)).toEqual([]);
    const second = feed(governor, EVAL_EVERY, 40);
    expect(second[0]).toMatchObject({ kind: 'down', rung: 'shadows' });
    expect(feed(governor, WINDOW, 40)[0]).toMatchObject({ kind: 'down', rung: 'selection' });
    expect(feed(governor, WINDOW, 40)[0]).toMatchObject({ kind: 'down', rung: 'exhausted' });
  });

  it('does not count a single slow frame, or a pause, as a miss', () => {
    const governor = new QualityGovernor('high', null, 0);
    feed(governor, 500, 16.7);
    expect(feed(governor, 1, 200)).toEqual([]);
    expect(feed(governor, 500, 16.7)).toEqual([]);
    // A gap resets the window, so a slow stretch right after it needs a whole new window to count.
    feed(governor, 10, 40);
    feed(governor, 1, GAP_MS + 1);
    expect(feed(governor, SETTLE_FRAMES + WINDOW - 1, 40)).toEqual([]);
  });

  it('ignores the frames after a pause while shaders and uploads settle', () => {
    const governor = new QualityGovernor('high', null, 0);
    feed(governor, 1, GAP_MS + 1);
    expect(feed(governor, SETTLE_FRAMES, 500)).toEqual([]);
    expect(governor.measured).toBe(0);
  });

  it('saves a lower pixel ratio for the next visit at the first rung, and a lower tier past it', () => {
    const governor = new QualityGovernor('high', null, 0);
    feed(governor, MISSING, 40);
    expect(governor.profile(1)).toMatchObject({ tier: 'high', pixelRatio: 1, shadows: true });
    feed(governor, WINDOW, 40);
    // Shadows went too: the canvas itself is too much, so the next visit starts a tier down, fresh.
    expect(governor.profile(2)).toMatchObject({ tier: 'balanced', pixelRatio: 1, shadows: true, trial: false });
  });

  it('on the lowest tier, saves the pixel ratio and shadows it had to give up', () => {
    const governor = new QualityGovernor('low', null, 0);
    feed(governor, MISSING, 40);
    feed(governor, WINDOW, 40);
    expect(governor.profile(1)).toMatchObject({ tier: 'low', pixelRatio: 0.75, shadows: false });
  });

  it('records the frame times it measured', () => {
    const governor = new QualityGovernor('high', null, 0);
    feed(governor, SETTLE_FRAMES, 16);
    feed(governor, 50, 16);
    feed(governor, 50, 20);
    const saved = governor.profile(5);
    expect(saved.medianMs).toBe(16);
    expect(saved.p95Ms).toBe(20);
    expect(saved.updated).toBe(5);
  });
});

describe('stepping up', () => {
  /** Frames of steady headroom worth `seconds`. */
  const healthy = (governor: QualityGovernor, seconds: number) => feed(governor, Math.ceil((seconds * 1000) / 16.7) + SETTLE_FRAMES, 16.7);

  it('earns nothing in less than ten minutes of headroom', () => {
    const governor = new QualityGovernor('balanced', null, 0);
    expect(healthy(governor, HEADROOM_SECONDS - 30)).toEqual([]);
    expect(governor.profile(1).tier).toBe('balanced');
  });

  it('after ten minutes, saves one tier up as a trial, and leaves the running session alone', () => {
    const governor = new QualityGovernor('balanced', null, 0);
    const events = healthy(governor, HEADROOM_SECONDS + 5);
    expect(events).toEqual([{ kind: 'up' }]);
    expect(governor.profile(2)).toMatchObject({ tier: 'high', trial: true, pixelRatio: TIERS.high.dprMax, shadows: true });
    expect(governor.runtime).toEqual(startRuntime('balanced', null));
    // Only once per session.
    expect(healthy(governor, HEADROOM_SECONDS + 5)).toEqual([]);
  });

  it('brings back what was given up before it raises the tier', () => {
    const profile: DeviceProfile = { ...freshProfile('balanced', 0), pixelRatio: 0.85, shadows: false };
    const governor = new QualityGovernor('balanced', profile, 0);
    healthy(governor, HEADROOM_SECONDS + 5);
    expect(governor.profile(1)).toMatchObject({ tier: 'balanced', shadows: true, pixelRatio: 0.85 });
    const next = new QualityGovernor('balanced', governor.profile(1), 0);
    healthy(next, HEADROOM_SECONDS + 5);
    expect(next.profile(2)).toMatchObject({ tier: 'balanced', pixelRatio: 1 });
    const third = new QualityGovernor('balanced', next.profile(2), 0);
    healthy(third, HEADROOM_SECONDS + 5);
    expect(third.profile(3)).toMatchObject({ tier: 'high', trial: true });
  });

  it('does not count a stretch with slow frames in it, and a miss starts the count again', () => {
    const governor = new QualityGovernor('balanced', null, 0);
    healthy(governor, HEADROOM_SECONDS - 60);
    // Frames that make 60 fps but not steadily: the slowest 5% are over the headroom limit.
    for (let i = 0; i < 400; i++) governor.push(i % 10 === 0 ? 23 : 15, 0);
    expect(governor.headroomSeconds).toBeLessThan(HEADROOM_SECONDS - 60);
    expect(healthy(governor, HEADROOM_SECONDS - 400)).toEqual([]);
  });

  it('never raises a session that had to step down', () => {
    const governor = new QualityGovernor('high', null, 0);
    feed(governor, MISSING, 40);
    expect(healthy(governor, HEADROOM_SECONDS + 5).some((e) => e.kind === 'up')).toBe(false);
  });

  it('does not go past the best tier, or to a tier a trial failed at', () => {
    const top = new QualityGovernor('high', null, 0);
    healthy(top, HEADROOM_SECONDS + 5);
    expect(top.profile(1)).toMatchObject({ tier: 'high', trial: false });
    const blocked: DeviceProfile = { ...freshProfile('balanced', 0), blocked: 'high' };
    const governor = new QualityGovernor('balanced', blocked, 0);
    healthy(governor, HEADROOM_SECONDS + 5);
    expect(governor.profile(1)).toMatchObject({ tier: 'balanced', blocked: 'high' });
  });
});

describe('a trial', () => {
  const trial: DeviceProfile = { ...freshProfile('high', 0), trial: true };

  it('goes back a tier and is never tried again if the visit has to step down at all', () => {
    const governor = new QualityGovernor('high', trial, 0);
    feed(governor, MISSING, 40);
    expect(governor.profile(1)).toMatchObject({ tier: 'balanced', trial: false, blocked: 'high', shadows: true });
  });

  it('is confirmed by another ten minutes of headroom', () => {
    const governor = new QualityGovernor('high', trial, 0);
    feed(governor, Math.ceil((HEADROOM_SECONDS * 1000) / 16.7) + 100, 16.7);
    expect(governor.profile(1)).toMatchObject({ tier: 'high', trial: false });
  });
});
