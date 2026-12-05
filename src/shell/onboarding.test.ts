import { describe, expect, it } from 'vitest';
import type { OnboardingResponse } from '../api/types';
import { currentStepIndex, isOnboardingComplete, onboardingRefetchInterval, onboardingSteps } from './onboarding';

const none: OnboardingResponse = {
  clientConnected: false,
  clientConnectedAtUtc: null,
  connectionStringSet: false,
  connectionStringSetAtUtc: null,
  firstSceneUploaded: false,
  firstSceneUploadedAtUtc: null,
  firstSessionRecorded: false,
  firstSessionRecordedAtUtc: null,
};

describe('onboardingSteps', () => {
  it('presents four facts as three steps, all open for a new project', () => {
    const steps = onboardingSteps(none);
    expect(steps.map((s) => s.id)).toEqual(['connect', 'scene', 'session']);
    expect(steps.every((s) => !s.done)).toBe(true);
    expect(currentStepIndex(steps)).toBe(0);
  });

  it('treats a connected client and a set connection string as the same step', () => {
    expect(onboardingSteps({ ...none, clientConnected: true })[0].done).toBe(true);
    expect(onboardingSteps({ ...none, connectionStringSet: true })[0].done).toBe(true);
  });

  it('takes the time from whichever signal has one', () => {
    const at = '2026-12-06T10:00:00Z';
    expect(onboardingSteps({ ...none, connectionStringSet: true, connectionStringSetAtUtc: at })[0].atUtc).toBe(at);
  });

  it('points at the first step that is not done', () => {
    const steps = onboardingSteps({ ...none, clientConnected: true, firstSceneUploaded: true });
    expect(steps.map((s) => s.done)).toEqual([true, true, false]);
    expect(currentStepIndex(steps)).toBe(2);
  });

  it('is complete only when every step is, and then stops polling', () => {
    const all = { ...none, clientConnected: true, connectionStringSet: true, firstSceneUploaded: true, firstSessionRecorded: true };
    expect(isOnboardingComplete(all)).toBe(true);
    expect(currentStepIndex(onboardingSteps(all))).toBe(-1);
    expect(onboardingRefetchInterval(all)).toBe(false);
    expect(onboardingRefetchInterval(none)).toBe(5_000);
    expect(onboardingRefetchInterval(undefined)).toBe(5_000);
    expect(isOnboardingComplete(undefined)).toBe(false);
  });
});
