import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/useAuth';
import { useWindowTitle } from '../../lib/useWindowTitle';
import { Brand } from '../../ui/Logo';
import { LegalLinks } from './TermsAgreement';

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-9">
      <h2 className="text-[18px] font-semibold text-fg">{title}</h2>
      <div className="mt-2 space-y-3 text-[15px] leading-6 text-fg-2">{children}</div>
    </section>
  );
}

/** The shared frame of the Terms and Privacy pages. Public: reachable signed out, from sign-up and the footer. */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  useWindowTitle(title);
  const { user } = useAuth();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-rule px-5 sm:px-8">
        <Link to={user ? '/projects' : '/login'} aria-label="MoodyBlues home">
          <Brand />
        </Link>
        <Link to={user ? '/projects' : '/login'} className="text-[14px] text-fg-2 transition-colors hover:text-fg">
          {user ? 'Back to projects' : 'Back to sign in'}
        </Link>
      </header>
      <main id="main" className="mx-auto w-full max-w-[720px] flex-1 px-5 pb-20 pt-10 sm:px-8">
        <h1 className="display text-[34px] leading-10 text-fg">{title}</h1>
        <p role="note" className="mt-5 rounded-[var(--radius-control)] border border-caution/40 bg-caution/10 px-4 py-3 text-[14px] text-caution">
          DRAFT. This text is a placeholder and not legal advice. The service owner will replace it with the final wording before launch.
        </p>
        {children}
      </main>
      <footer className="border-t border-rule px-5 py-5 text-[13px] sm:px-8">
        <LegalLinks />
      </footer>
    </div>
  );
}
