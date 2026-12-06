import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useWindowTitle } from '../../lib/useWindowTitle';
import { DEMO_POSE } from '../../stage/DemoScene';
import { framedDemoPose } from '../../stage/demoFraming';
import { StageWindow } from '../../stage/StageWindow';
import { idleView, useStage, type StageView } from '../../stage/store';
import { useStageView } from '../../stage/useStageView';
import { cn } from '../../ui/cn';
import { Brand } from '../../ui/Logo';
import { LegalLinks } from '../legal/TermsAgreement';

/**
 * The shell every signed-out page shares: the content column, and the product's own scene in a rounded
 * window (beside the column on a desktop, above it on a phone). `sceneOverlay` sits at the bottom of the
 * window in place of the headline.
 */
export function SignedOutLayout({
  title,
  children,
  sceneOverlay,
  stage = true,
  wide = false,
}: {
  /** The document title; omit for the bare product name. */
  title?: string;
  children: ReactNode;
  sceneOverlay?: ReactNode;
  /** False until it is known the scene is wanted (the landing page waits for sign-in to resolve, so a signed-in visitor never sees it flash). */
  stage?: boolean;
  /** Room for a headline: the content column's text may run wider than a form's. */
  wide?: boolean;
}) {
  useWindowTitle(title);

  // The window's size decides how wide the courtyard is framed; the store has where the window is in the canvas.
  const width = useStage((s) => window.innerWidth - s.inset.left - s.inset.right);
  const height = useStage((s) => window.innerHeight - s.inset.top - s.inset.bottom);
  const canvasHeight = window.innerHeight;
  const pose = useMemo(() => framedDemoPose(DEMO_POSE, width, height, canvasHeight), [width, height, canvasHeight]);
  const view: StageView = { id: 'signed-out', content: 'demo', pose, drift: true, dim: 1, durationMs: 0 };
  useStageView(stage ? view : idleView('signed-out'));

  return (
    <div className="relative isolate flex min-h-dvh flex-col lg:flex-row">
      <main id="main" className="flex w-full flex-col px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6 sm:px-12 lg:w-[40%] lg:min-w-[480px] lg:max-w-[640px] lg:px-14 lg:py-10">
        <Link to="/" aria-label="MoodyBlues home" className="w-fit">
          <Brand />
        </Link>

        <div className="flex flex-1 items-center py-10 lg:py-12">
          <div className={cn('w-full animate-rise lg:ml-10', wide ? 'max-w-[500px]' : 'max-w-[400px]')}>{children}</div>
        </div>
        <LegalLinks className="text-[13px] lg:ml-10" />
      </main>

      <section aria-label="A recorded scene" className="order-first p-3 lg:order-last lg:flex-1 lg:py-6 lg:pl-0 lg:pr-6">
        <StageWindow
          interactive={false}
          className={cn('rounded-[18px] lg:h-full', sceneOverlay ? 'h-[46svh]' : 'h-[30svh]')}
          contentClassName="flex flex-col justify-end"
        >
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[inherit] bg-gradient-to-t from-world-0 via-world-0/40 via-25% to-transparent to-50%" />
          {sceneOverlay ? (
            <div className="relative p-3 lg:px-8 lg:pb-8">{sceneOverlay}</div>
          ) : (
            <p className="display relative px-5 pb-5 text-[22px] leading-7 text-fg lg:px-12 lg:pb-12 lg:text-[34px] lg:leading-10 xl:px-14">Hindsight, in three dimensions.</p>
          )}
        </StageWindow>
      </section>
    </div>
  );
}
