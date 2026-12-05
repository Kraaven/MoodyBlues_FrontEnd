import type { ReactNode } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import { useOnboarding } from '../api/queries';
import { ErrorState, Skeleton } from '../ui/States';
import { cn } from '../ui/cn';
import { formatAgo } from '../lib/format';
import { currentStepIndex, isOnboardingComplete, onboardingSteps, type OnboardingStepId } from './onboarding';

const HOW: Record<OnboardingStepId, ReactNode> = {
  connect: (
    <>
      In Unity, open <b className="font-medium text-fg">MoodyBlues &gt; Settings</b>, paste the project&rsquo;s record key and press <b className="font-medium text-fg">Test Connection</b>. Paste the upload
      key in the Editor too, so it can upload scenes. Get both from <b className="font-medium text-fg">Unity connection</b>.
    </>
  ),
  scene: (
    <>
      Add <code className="font-mono text-[12px] text-fg">MoodyBluesSessionManager</code> and <code className="font-mono text-[12px] text-fg">MoodyBluesRuntimeManager</code> to the scene, then choose{' '}
      <b className="font-medium text-fg">MoodyBlues &gt; Export This Scene</b> (builds also upload scenes automatically). Scenes are uploaded with the upload key.
    </>
  ),
  session: (
    <>
      Press Play in the Editor or run a build with the record key. The session appears here while it is recording, and can be opened in 3D once it ends.
    </>
  ),
};

/**
 * Getting started, as a checklist that ticks itself: the server says which things have happened
 * (a valid key used, a scene uploaded, a session recorded) and this asks again every few seconds
 * until all three have. Once they have it collapses to one line.
 */
export function SetupChecklist({ projectId, className }: { projectId: string; className?: string }) {
  const onboarding = useOnboarding(projectId);

  if (onboarding.isError && !onboarding.data) {
    return <ErrorState className={className} error={onboarding.error} title="Setup progress did not load" onRetry={() => onboarding.refetch()} />;
  }
  if (!onboarding.data) return <Skeleton className={cn('h-40', className)} />;

  const steps = onboardingSteps(onboarding.data);
  const complete = isOnboardingComplete(onboarding.data);
  const current = currentStepIndex(steps);
  const doneCount = steps.filter((s) => s.done).length;

  const list = (
    <ol className="relative">
      {steps.map((step, i) => {
        const active = i === current;
        return (
          <li key={step.id} className="relative flex gap-4 pb-6 last:pb-0" aria-current={active ? 'step' : undefined}>
            {i < steps.length - 1 && <span aria-hidden="true" className="absolute left-[15px] top-9 bottom-1 w-px bg-rule-strong" />}
            <span
              className={cn(
                'tabular relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-mono text-[12px]',
                step.done ? 'bg-ok/18 text-ok' : active ? 'bg-accent/18 text-accent' : 'bg-ink-4 text-fg-3',
              )}
            >
              {step.done ? <Check aria-hidden="true" className="h-4 w-4" /> : String(i + 1).padStart(2, '0')}
              <span className="sr-only">{step.done ? 'Done' : active ? 'Next' : 'To do'}</span>
            </span>
            <div className="min-w-0 pt-0.5">
              <p className={cn('text-[15px] font-medium', step.done ? 'text-fg-2' : 'text-fg')}>
                {step.title}
                {step.done && step.atUtc && <span className="ml-2 text-[12px] font-normal text-fg-3">{formatAgo(step.atUtc)}</span>}
              </p>
              {!step.done && <p className="mt-1 text-[13px] leading-5 text-fg-2">{HOW[step.id]}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );

  if (complete) {
    return (
      <details className={cn('group rounded-[var(--radius-card)] border border-rule bg-ink-1 px-4 py-3', className)}>
        <summary className="flex cursor-pointer list-none items-center gap-2 text-[14px] text-fg-2 transition-colors hover:text-fg [&::-webkit-details-marker]:hidden">
          <ChevronRight aria-hidden="true" className="h-4 w-4 transition-transform group-open:rotate-90" />
          <Check aria-hidden="true" className="h-4 w-4 text-ok" />
          Setup complete
        </summary>
        <div className="mt-4">{list}</div>
      </details>
    );
  }

  return (
    <section aria-label="Getting started" className={cn('rounded-[var(--radius-card)] border border-rule bg-ink-1 p-5 sm:p-6', className)}>
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[16px] font-medium text-fg">Getting started</h2>
        <p role="status" className="tabular text-[13px] text-fg-3">
          {doneCount} of {steps.length} done · checks every few seconds
        </p>
      </div>
      {list}
    </section>
  );
}
