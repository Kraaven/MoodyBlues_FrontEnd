import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';

import { inviteParams } from '../../auth/loginFlow';
import { useAuth } from '../../auth/useAuth';
import { Button } from '../../ui/Button';
import { CodeField } from '../../ui/CodeField';
import { Field, FormError } from '../../ui/Field';
import { TermsAgreement } from '../legal/TermsAgreement';
import { SignedOutLayout } from './SignedOutLayout';
import { useSubmit } from './useSubmit';

/** Accepting an invitation: the emailed address and 8-digit code (prefilled from the link's `?email=&code=`), a new password and the terms. Success signs in. */
export function InvitePage() {
  const { user, acceptInvite } = useAuth();
  const [params] = useSearchParams();
  const location = useLocation();
  const prefill = inviteParams(params);
  const stateEmail = (location.state as { email?: unknown } | null)?.email;
  const [email, setEmail] = useState(prefill.email || (typeof stateEmail === 'string' ? stateEmail : ''));
  const [code, setCode] = useState(prefill.code);
  const [password, setPassword] = useState('');
  const [agreed, setAgreed] = useState(false);
  const { error, busy, run } = useSubmit();

  if (user) return <Navigate to="/projects" replace />;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void run(() => acceptInvite(email.trim(), code, password, agreed));
  };

  return (
    <SignedOutLayout title="Accept invitation">
      <h1 className="display text-[34px] leading-10 text-fg">Accept your invitation</h1>
      <p className="mt-2 text-[15px] text-fg-2">Enter the email address and the 8-digit code from your invitation, and choose a password. The code works for 72 hours.</p>

      <form onSubmit={onSubmit} className="mt-9 space-y-6">
        <Field label="Email address" type="email" autoComplete="email" placeholder="you@studio.com" required autoFocus={!prefill.email} value={email} onChange={(e) => setEmail(e.target.value)} />
        <CodeField value={code} onChange={setCode} />
        <Field
          label="Password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          hint="At least 8 characters."
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <TermsAgreement checked={agreed} onChange={setAgreed} />
        <FormError>{error}</FormError>
        <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!agreed}>
          Create my account
        </Button>
      </form>

      <p className="mt-8 text-[14px] text-fg-2">
        Already have an account?{' '}
        <Link to="/login" className="text-accent transition-colors hover:text-accent-hover">
          Sign in
        </Link>
      </p>
    </SignedOutLayout>
  );
}
