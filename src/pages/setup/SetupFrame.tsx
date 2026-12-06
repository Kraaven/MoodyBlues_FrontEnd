import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { DEMO_POSE } from '../../stage/DemoScene';
import { StageWindow } from '../../stage/StageWindow';
import type { StageView } from '../../stage/store';
import { reducedMotion } from '../../stage/support';
import { useStageView } from '../../stage/useStageView';
import { Brand } from '../../ui/Logo';

const DEMO: StageView = { id: 'setup', content: 'demo', pose: DEMO_POSE, drift: !reducedMotion(), dim: 1, durationMs: 0 };

/**
 * The shared look of the pages that get a project going: the live demo scene fills the window, a
 * scrim keeps the left side calm, and one glass panel carries the task. It deliberately sits outside
 * the workspace shell, so there is nothing to wander off to until the job is done. `bar` is the
 * right-hand side of the thin top bar (the project name and a way out).
 */
export function SetupFrame({ bar, children }: { bar?: ReactNode; children: ReactNode }) {
  useStageView(DEMO);

  return (
    <div className="relative isolate min-h-dvh">
      <StageWindow interactive={false} className="fixed inset-0 z-0" />
      {/* Wide screens keep the scene visible on the right; narrow ones fade it from the bottom so the panel stays readable. */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 bg-gradient-to-t from-ink-2 via-ink-2/85 to-ink-2/50 lg:hidden" />
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 hidden bg-gradient-to-r from-ink-2 via-ink-2/60 via-45% to-transparent to-80% lg:block" />

      <div className="relative z-10 flex min-h-dvh flex-col">
        <header className="flex h-16 shrink-0 items-center justify-between gap-3 px-5 sm:px-10">
          <Link to="/projects" aria-label="MoodyBlues projects">
            <Brand />
          </Link>
          <div className="flex min-w-0 items-center gap-3 text-[14px]">{bar}</div>
        </header>

        <main id="main" className="flex-1 px-5 pb-12 pt-4 sm:px-10 lg:pt-10">
          <div className="glass w-full max-w-[520px] rounded-[var(--radius-dialog)] p-6 sm:p-8">{children}</div>
        </main>
      </div>
    </div>
  );
}
