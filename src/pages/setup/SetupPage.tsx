import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { Navigate, useParams } from 'react-router-dom';
import { useOnboarding, useProject, useProjectSessions, useScene } from '../../api/queries';
import { formatAgo } from '../../lib/format';
import { useWindowTitle } from '../../lib/useWindowTitle';
import { currentStepIndex, isOnboardingComplete, onboardingSteps, type OnboardingStep, type OnboardingStepId } from '../../shell/onboarding';
import { KeyBlock, keyCopy } from '../../shell/projectKeys';
import { Button, LinkButton } from '../../ui/Button';
import { cn } from '../../ui/cn';
import { ErrorState, Skeleton } from '../../ui/States';
import { DEFAULT_FILTER, defaultVersion } from '../project/recordingsFilter';
import { SetupFrame } from './SetupFrame';

const TITLES: Record<OnboardingStepId, string> = {
  connect: 'Connect Unity',
  scene: 'Upload a scene',
  session: 'Make a recording',
};

const B = ({ children }: { children: string }) => <b className="font-medium text-fg">{children}</b>;
const Code = ({ children }: { children: string }) => <code className="font-mono text-[12px] text-fg">{children}</code>;

/**
 * Getting a new project going, as three steps that tick themselves. The server says what has
 * happened (a valid key used, a scene uploaded, a session recorded) and `useOnboarding` asks again
 * every few seconds until all three have. When they have, the page ends in a way into the first
 * recording. A project that was already set up when this page opens has nothing to do here and goes
 * to its own page.
 */
export function SetupPage() {
  const { projectId = '' } = useParams();
  const project = useProject(projectId);
  const onboarding = useOnboarding(projectId);
  useWindowTitle(project.data ? `Set up ${project.data.name}` : 'Set up');

  // Only a project that was already complete on arrival is sent away; one that completes while the page is open gets the finish state.
  const [startedComplete, setStartedComplete] = useState<boolean | null>(null);
  useEffect(() => {
    if (onboarding.data && startedComplete === null) setStartedComplete(isOnboardingComplete(onboarding.data));
  }, [onboarding.data, startedComplete]);
  if (startedComplete) return <Navigate to={`/projects/${projectId}`} replace />;

  const bar = (
    <>
      {project.data && <span className="truncate text-fg-2">{project.data.name}</span>}
      <LinkButton to={`/projects/${projectId}`} variant="ghost" size="sm">
        Skip for now
      </LinkButton>
    </>
  );

  return (
    <SetupFrame bar={bar}>
      {onboarding.isError && !onboarding.data ? (
        <ErrorState error={onboarding.error} title="Setup progress did not load" onRetry={() => onboarding.refetch()} />
      ) : !onboarding.data || !project.data ? (
        <Skeleton className="h-64" />
      ) : isOnboardingComplete(onboarding.data) ? (
        <Finished projectId={projectId} />
      ) : (
        <Steps steps={onboardingSteps(onboarding.data)} project={project.data} />
      )}
    </SetupFrame>
  );
}

function Steps({ steps, project }: { steps: OnboardingStep[]; project: NonNullable<ReturnType<typeof useProject>['data']> }) {
  const current = currentStepIndex(steps);

  return (
    <>
      <p className="eyebrow">Set up · {steps.filter((s) => s.done).length} of {steps.length} done</p>
      <ol className="mt-5 space-y-5">
        {steps.map((step, i) => {
          const active = i === current;
          const number = String(i + 1).padStart(2, '0');
          return (
            <li key={step.id} aria-current={active ? 'step' : undefined}>
              {step.done ? (
                <p className="flex items-center gap-3 text-[14px] text-fg-2">
                  <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-ok" />
                  <span>{TITLES[step.id]}</span>
                  {step.atUtc && <span className="text-[12px] text-fg-3">{formatAgo(step.atUtc)}</span>}
                </p>
              ) : active ? (
                <div>
                  <h2 className="display flex items-baseline gap-3 text-[22px] leading-7 text-fg">
                    <span className="tabular font-mono text-[12px] text-accent">{number}</span>
                    {TITLES[step.id]}
                  </h2>
                  <div className="mt-4 space-y-4 text-[14px] leading-6 text-fg-2">
                    <StepBody id={step.id} project={project} />
                  </div>
                  <p role="status" className="mt-5 flex items-center gap-2 text-[13px] text-fg-3">
                    <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-accent" />
                    Waiting for Unity…
                  </p>
                </div>
              ) : (
                <p className={cn('flex items-baseline gap-3 text-[14px] text-fg-3')}>
                  <span className="tabular font-mono text-[12px]">{number}</span>
                  {TITLES[step.id]}
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}

function StepBody({ id, project }: { id: OnboardingStepId; project: NonNullable<ReturnType<typeof useProject>['data']> }) {
  if (id === 'connect') {
    return (
      <>
        <p>
          In Unity open <B>MoodyBlues &gt; Settings</B> and paste both keys, then press <B>Test Connection</B>.
        </p>
        <KeyBlock copy={keyCopy(project, 'record')} />
        <KeyBlock copy={keyCopy(project, 'upload')} />
      </>
    );
  }
  if (id === 'scene') {
    return (
      <p>
        Add <Code>MoodyBluesSessionManager</Code> and <Code>MoodyBluesRuntimeManager</Code> to the scene, then choose <B>MoodyBlues &gt; Export This Scene</B> to upload it.
      </p>
    );
  }
  return (
    <p>
      Press <B>Play</B> in the Editor, or run a build. The recording shows up here as it records.
    </p>
  );
}

/** The end of the flow: a way into the newest recording, which is the one just made. */
function Finished({ projectId }: { projectId: string }) {
  // The recordings list is per scene and version: the first recording is in the most recently updated scene's current version.
  const project = useProject(projectId).data;
  const sceneId = project?.scenes.reduce((a, b) => (b.updatedAtUtc > a.updatedAtUtc ? b : a))?.sceneId;
  const scene = useScene(projectId, sceneId).data;
  const filter = { ...DEFAULT_FILTER, sceneId: sceneId ?? '', version: scene ? defaultVersion(scene) : '' };
  const newest = useProjectSessions(projectId, filter, scene).data?.items[0];
  const watch = newest ? `/projects/${projectId}/scenes/${encodeURIComponent(newest.sceneId)}/sessions/${encodeURIComponent(newest.id)}` : null;

  return (
    <div>
      <p className="eyebrow">Set up · done</p>
      <h1 className="display mt-4 text-[30px] leading-9 text-fg">Your first recording is in.</h1>
      <p className="mt-3 text-[15px] leading-6 text-fg-2">Open it in 3D and scrub through what happened.</p>
      <div className="mt-7 flex flex-wrap items-center gap-3">
        {watch ? (
          <LinkButton to={watch} size="lg">
            Watch it
          </LinkButton>
        ) : (
          <Button size="lg" disabled>
            Watch it
          </Button>
        )}
        <LinkButton to={`/projects/${projectId}`} size="lg" variant="secondary">
          Go to project
        </LinkButton>
      </div>
    </div>
  );
}

