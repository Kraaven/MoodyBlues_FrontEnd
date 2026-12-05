import type { OnboardingResponse } from '../api/types';

export type OnboardingStepId = 'connect' | 'scene' | 'session';

export interface OnboardingStep {
  id: OnboardingStepId;
  title: string;
  done: boolean;
  /** When the step first happened; null while it has not. */
  atUtc: string | null;
}

export const ONBOARDING_POLL_MS = 5_000;

/**
 * The checklist for a project. The server reports four facts, but `clientConnected` and
 * `connectionStringSet` are one signal (the first time a valid key was used), so they are one step.
 */
export function onboardingSteps(o: OnboardingResponse): OnboardingStep[] {
  const connected = o.clientConnected || o.connectionStringSet;
  return [
    { id: 'connect', title: 'Unity connected', done: connected, atUtc: o.clientConnectedAtUtc ?? o.connectionStringSetAtUtc },
    { id: 'scene', title: 'First scene uploaded', done: o.firstSceneUploaded, atUtc: o.firstSceneUploadedAtUtc },
    { id: 'session', title: 'First session recorded', done: o.firstSessionRecorded, atUtc: o.firstSessionRecordedAtUtc },
  ];
}

export function isOnboardingComplete(o: OnboardingResponse | undefined): boolean {
  return o !== undefined && onboardingSteps(o).every((s) => s.done);
}

/** The first step still to do: the one the guide points at. -1 when everything is done. */
export function currentStepIndex(steps: OnboardingStep[]): number {
  return steps.findIndex((s) => !s.done);
}

/** How often to ask again: every few seconds while there is something left, never once everything is done. */
export function onboardingRefetchInterval(data: OnboardingResponse | undefined): number | false {
  return isOnboardingComplete(data) ? false : ONBOARDING_POLL_MS;
}
