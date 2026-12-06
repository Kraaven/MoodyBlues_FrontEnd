import { useEffect, useState, type ReactNode } from 'react';
import { useRecentActivity } from '../pages/useRecentActivity';
import { cn } from '../ui/cn';
import { LegalLinks } from '../pages/legal/TermsAgreement';
import { justClosed, useHandoff } from '../stage/handoff';
import { useBackdropAvailable } from '../stage/useProjectBackdrop';
import { TopBar, type Crumb } from './TopBar';

/**
 * The frame of every browse page: one slim top bar and a main column. There is no sidebar; the
 * breadcrumb in the bar is the navigation and its project crumb switches projects.
 *
 * With `backdrop`, the page sits over the live 3D scene (the page calls `useProjectBackdrop` or
 * `useDemoBackdrop`): it paints no surface of its own, only a scrim that keeps text readable, and the
 * top bar turns to glass. Where no backdrop is drawn (a narrow screen, no WebGL) it falls back to the
 * plain surface.
 *
 * Opening a recording fades the whole page out (the stage rises behind it); a page that appears as the
 * studio closes fades in (see stage/handoff.ts).
 */
export function WorkspaceLayout({ children, crumbs, backdrop = false }: { children: ReactNode; crumbs?: Crumb[]; backdrop?: boolean }) {
  const over = useBackdropAvailable() && backdrop;
  const leaving = useHandoff((s) => s.leaving);
  const [arriving] = useState(justClosed);
  // Whatever happens next (the recording opened, or the click came to nothing), the page is shown again once it is left.
  useEffect(() => () => useHandoff.setState({ leaving: false }), []);
  const { now } = useRecentActivity();
  const first = now[0];
  const liveHref =
    first?.session && first.scene
      ? `/projects/${first.project.id}/scenes/${encodeURIComponent(first.scene.sceneId)}/sessions/${encodeURIComponent(first.session.id)}`
      : undefined;

  return (
    <div className={cn('flex min-h-dvh flex-col', leaving && 'handoff-out', arriving && 'handoff-in')}>
      {/* Above the Stage (-z-10), below the page: a vertical wash, heavier toward the bottom where the content is. */}
      {over && <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-[9] bg-linear-to-b from-ink-2/60 to-ink-2/85" />}
      <TopBar crumbs={crumbs} live={now.length > 0} liveHref={liveHref} glass={over} />
      <main id="main" className="relative isolate min-w-0 flex-1">
        {children}
      </main>
      <footer className="shrink-0 border-t border-rule px-5 py-4 text-[12px] sm:px-8">
        <LegalLinks />
      </footer>
    </div>
  );
}

/** A list or group of content on a backdrop page: a translucent rounded surface over the scene. */
export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('glass rounded-[var(--radius-card)] border border-rule-strong/60', className)}>{children}</div>;
}

/** The padded content column inside a layout. */
export function PageBody({ children, className, width = 'wide' }: { children: ReactNode; className?: string; width?: 'wide' | 'narrow' }) {
  return <div className={cn('mx-auto w-full px-5 pb-20 pt-8 sm:px-8 lg:pt-10', width === 'wide' ? 'max-w-[1120px]' : 'max-w-[640px]', className)}>{children}</div>;
}

/** A page title with one line of meta under it, and the page's actions on the right. */
export function PageHeader({ title, meta, actions }: { title: ReactNode; meta?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
      <div className="min-w-0 max-w-full">
        <h1 className="display truncate text-[30px] leading-9 text-fg sm:text-[34px] sm:leading-10">{title}</h1>
        {meta && <p className="mt-1.5 text-[14px] text-fg-2">{meta}</p>}
      </div>
      {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
