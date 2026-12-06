import { Navigate } from 'react-router-dom';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { LinkButton } from '../ui/Button';
import { DemoTimeline } from './DemoTimeline';
import { SignedOutLayout } from './auth/SignedOutLayout';

const QUIET_LINK = 'text-fg-2 underline decoration-rule-strong underline-offset-4 transition-colors hover:text-fg';

/**
 * What a signed-out visitor to `/` sees: the same page as sign-in (the product's own scene beside the content),
 * with a small timeline over the scene to play with. Someone who is signed in goes straight to their projects.
 * Registration is invite-only by default, so the main ways in are Sign in and "Have an invite?"; the sign-up
 * page says plainly when it is closed.
 */
export function LandingPage() {
  const { user, isLoading } = useAuth();
  if (user) return <Navigate to="/projects" replace />;

  return (
    // The scene is only asked for once we know nobody is signed in; otherwise a signed-in visitor sees it flash before being redirected.
    <SignedOutLayout wide stage={!isLoading} sceneOverlay={<DemoTimeline />}>
      <h1 className="display text-[36px] leading-[42px] text-fg sm:text-[44px] sm:leading-[50px]">Watch your playtest again, from any angle.</h1>
      <p className="mt-5 text-[16px] leading-7 text-fg-2">
        MoodyBlues records play sessions in your Unity Editor or builds and replays them in the browser: the whole scene, every moving object, every log on a timeline. Send a recording
        to anyone with a link; they need no account and nothing to install.
      </p>
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <LinkButton to="/login" size="lg">
          Sign in
        </LinkButton>
        <LinkButton to="/invite" size="lg" variant="secondary">
          Have an invite?
        </LinkButton>
      </div>
      <p className="mt-5 text-[14px] text-fg-3">
        New here?{' '}
        <Link to="/register" className={QUIET_LINK}>
          Sign up
        </Link>
        . Accounts may be invite-only.
      </p>
      <p className="mt-2 text-[14px]">
        <Link to="/docs" className="text-fg-3 transition-colors hover:text-fg-2">
          Documentation
        </Link>
      </p>
    </SignedOutLayout>
  );
}
