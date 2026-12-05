import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { LegalLinks } from '../pages/legal/TermsAgreement';
import { LinkButton } from '../ui/Button';
import { Brand } from '../ui/Logo';

/** The frame of the pages anyone can open (documentation, "not found"): the brand, a way in, and the legal links. */
export function PublicLayout({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-rule bg-ink-2/95 px-4 sm:px-8">
        <Link to={user ? '/projects' : '/'} aria-label="MoodyBlues home">
          <Brand />
        </Link>
        <nav aria-label="Site" className="flex items-center gap-1 text-[14px] sm:gap-3">
          <Link to="/docs" className="rounded-[var(--radius-control)] px-2.5 py-1.5 text-fg-2 transition-colors hover:text-fg">
            Docs
          </Link>
          {user ? (
            <LinkButton to="/projects" size="sm" variant="secondary">
              Projects
            </LinkButton>
          ) : (
            <LinkButton to="/login" size="sm" variant="secondary">
              Sign in
            </LinkButton>
          )}
        </nav>
      </header>
      <main id="main" className="min-w-0 flex-1">
        {children}
      </main>
      <footer className="shrink-0 border-t border-rule px-5 py-4 text-[12px] sm:px-8">
        <LegalLinks />
      </footer>
    </div>
  );
}
