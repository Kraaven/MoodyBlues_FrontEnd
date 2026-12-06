import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useOnboarding } from '../api/queries';
import { isOnboardingComplete, onboardingSteps } from './onboarding';

/**
 * A single quiet line on the project page while setup is unfinished, pointing back to the setup
 * flow. It says nothing while the answer is loading and nothing once everything has happened.
 */
export function SetupBanner({ projectId }: { projectId: string }) {
  const { data } = useOnboarding(projectId);
  if (!data || isOnboardingComplete(data)) return null;

  const steps = onboardingSteps(data);
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-rule py-3 text-[14px] text-fg-2">
      <span className="tabular">
        Setup: {steps.filter((s) => s.done).length} of {steps.length} done
      </span>
      <Link to={`/projects/${projectId}/setup`} className="inline-flex items-center gap-1 text-accent transition-colors hover:text-fg">
        Continue setup
        <ArrowRight aria-hidden="true" className="h-4 w-4" />
      </Link>
    </p>
  );
}
