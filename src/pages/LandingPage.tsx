import { Navigate } from 'react-router-dom';
import { Box, Link2, Radio } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { useMediaQuery } from '../lib/useMediaQuery';
import { useWindowTitle } from '../lib/useWindowTitle';
import { LegalLinks } from './legal/TermsAgreement';
import { DEMO_POSE } from '../stage/DemoScene';
import { StageWindow } from '../stage/StageWindow';
import { idleView, type StageView } from '../stage/store';
import { useStageView } from '../stage/useStageView';
import { LinkButton } from '../ui/Button';
import { Brand, Mark } from '../ui/Logo';

const DEMO: StageView = { id: 'landing', content: 'demo', pose: DEMO_POSE, drift: true, dim: 1, durationMs: 0 };

const POINTS = [
  { icon: Radio, title: 'Record', body: 'Add MoodyBlues to your Unity project. Every play session, in the Editor or a build, streams to your project as it happens.' },
  { icon: Box, title: 'Replay in 3D', body: 'Open any session in the browser: every object where it was, a timeline with every log and error marked, and an inspector for anything you click.' },
  { icon: Link2, title: 'Share a link', body: 'Send a recording to a teammate or a tester. They watch it in the browser, with no account and nothing to install. Embed it, or add notes for them.' },
];

/**
 * What a signed-out visitor to `/` sees: what the product does, the product's own scene behind it,
 * and the ways in. Someone who is signed in goes straight to their projects. Registration is
 * invite-only by default, so the main ways in are Sign in and "Have an invite?"; the sign-up page
 * says plainly when it is closed.
 */
export function LandingPage() {
  const { user, isLoading } = useAuth();
  const wide = useMediaQuery('(min-width: 1024px)');
  useStageView(wide && !user ? DEMO : idleView('landing'));
  useWindowTitle(undefined);

  if (isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Mark className="animate-pulse text-[40px]" />
      </div>
    );
  }
  if (user) return <Navigate to="/projects" replace />;

  return (
    <div className="relative isolate min-h-dvh">
      {wide && <StageWindow interactive={false} className="fixed inset-0 z-0" />}
      {wide && <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 bg-gradient-to-r from-ink-2 via-ink-2/75 via-45% to-transparent to-80%" />}

      <div className="relative z-10 flex min-h-dvh flex-col">
        <header className="flex h-16 shrink-0 items-center justify-between gap-3 px-5 sm:px-10">
          <Link to="/" aria-label="MoodyBlues home">
            <Brand />
          </Link>
          <nav aria-label="Site" className="flex items-center gap-1 text-[14px] sm:gap-3">
            <Link to="/docs" className="rounded-[var(--radius-control)] px-2.5 py-1.5 text-fg-2 transition-colors hover:text-fg">
              Docs
            </Link>
            <LinkButton to="/login" size="sm" variant="secondary">
              Sign in
            </LinkButton>
          </nav>
        </header>

        <main id="main" className="flex-1 px-5 pb-16 pt-10 sm:px-10 lg:pt-20">
          <div className="max-w-[560px]">
            <p className="eyebrow">For Unity teams</p>
            <h1 className="display mt-4 text-[40px] leading-[46px] text-fg sm:text-[52px] sm:leading-[58px]">Hindsight, in three dimensions.</h1>
            <p className="mt-5 text-[17px] leading-7 text-fg-2">
              MoodyBlues records your Unity play sessions and replays them in your browser: the whole scene, every moving object, every log, on a timeline you can scrub. Share a recording with
              a link and anyone can watch it.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <LinkButton to="/login" size="lg">
                Sign in
              </LinkButton>
              <LinkButton to="/invite" size="lg" variant="secondary">
                Have an invite?
              </LinkButton>
            </div>
            <p className="mt-4 text-[14px] text-fg-3">
              New here? <Link to="/register" className="text-fg-2 underline decoration-rule-strong underline-offset-4 transition-colors hover:text-fg">Sign up</Link>. Accounts may be by invitation only.
            </p>
          </div>

          <ul aria-label="What it does" className="mt-16 grid max-w-[1000px] gap-4 md:grid-cols-3">
            {POINTS.map(({ icon: Icon, title, body }) => (
              <li key={title} className="rounded-[var(--radius-card)] border border-rule bg-ink-1/85 p-5 backdrop-blur-sm">
                <Icon aria-hidden="true" className="h-5 w-5 text-accent" strokeWidth={1.6} />
                <h2 className="mt-4 text-[16px] font-medium text-fg">{title}</h2>
                <p className="mt-1.5 text-[14px] leading-6 text-fg-2">{body}</p>
              </li>
            ))}
          </ul>
        </main>

        <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-4 text-[13px] sm:px-10">
          <LegalLinks />
          <span aria-hidden="true" className="text-fg-3">
            ·
          </span>
          <Link to="/docs" className="text-fg-3 transition-colors hover:text-fg-2">
            Documentation
          </Link>
        </footer>
      </div>
    </div>
  );
}
