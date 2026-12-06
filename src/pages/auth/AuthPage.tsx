import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';

import { useAuth } from '../../auth/useAuth';
import { safeRedirect } from '../../auth/redirect';
import type { PendingVerificationResponse } from '../../api/types';
import { Button } from '../../ui/Button';
import { Field, FormError, FormNotice } from '../../ui/Field';
import { SignedOutLayout } from './SignedOutLayout';
import { registrationError, useSubmit } from './useSubmit';
import { VerifyLogin } from './VerifyLogin';
import { VerifyRegistration } from './VerifyRegistration';

/** Sign in and create account. Creating an account is two steps: details, then the emailed code. The password stays in this component's state until the code is verified; it is never stored. */
export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { user, login, register, expired } = useAuth();
  const location = useLocation();
  const state = location.state as { from?: unknown; email?: unknown; notice?: unknown } | null;
  const from = safeRedirect(state?.from);
  const notice = typeof state?.notice === 'string' ? state.notice : null;
  const [email, setEmail] = useState(typeof state?.email === 'string' ? state.email : '');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState<PendingVerificationResponse | null>(null);
  // An administrator's sign-in has a second step: the emailed code. The password stays here, in memory, for it.
  const [codeStep, setCodeStep] = useState<PendingVerificationResponse | null>(null);
  const { error, busy, run } = useSubmit();
  const login_ = mode === 'login';

  if (user) return <Navigate to={from} replace />;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (!login_) {
        setPending(await register(email.trim()));
        return;
      }
      const result = await login(email.trim(), password);
      if (result.kind === 'code') setCodeStep({ email: result.email, resendAfterSeconds: result.resendAfterSeconds });
    }, login_ ? undefined : registrationError);
  };

  if (codeStep) {
    return (
      <SignedOutLayout title="Enter your code">
        <VerifyLogin
          email={codeStep.email}
          password={password}
          resendAfterSeconds={codeStep.resendAfterSeconds}
          onBack={() => {
            setCodeStep(null);
            setPassword('');
          }}
        />
      </SignedOutLayout>
    );
  }

  if (pending) {
    return (
      <SignedOutLayout title="Verify your email">
        <VerifyRegistration
          email={pending.email}
          password={password}
          resendAfterSeconds={pending.resendAfterSeconds}
          onChangeEmail={() => {
            setPending(null);
            setPassword('');
          }}
        />
      </SignedOutLayout>
    );
  }

  return (
    <SignedOutLayout title={login_ ? 'Sign in' : 'Create account'}>
      <h1 className="display text-[34px] leading-10 text-fg">{login_ ? 'Sign in' : 'Create your account'}</h1>
      <p className="mt-2 text-[15px] text-fg-2">{login_ ? 'Watch your play sessions again, in 3D.' : 'It takes a minute.'}</p>

      <form onSubmit={onSubmit} className="mt-9 space-y-6">
        {notice && login_ && <FormNotice>{notice}</FormNotice>}
        {expired && login_ && <FormNotice>Your session expired. Sign in again.</FormNotice>}
        <Field
          label="Email address"
          type="email"
          autoComplete="email"
          placeholder="you@studio.com"
          required
          autoFocus
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Field
          label="Password"
          type="password"
          autoComplete={login_ ? 'current-password' : 'new-password'}
          required
          minLength={login_ ? undefined : 8}
          hint={login_ ? undefined : 'At least 8 characters.'}
          aside={
            login_ ? (
              <Link to="/forgot-password" state={{ email: email.trim(), from }} className="text-fg-2 transition-colors hover:text-fg">
                Forgot password?
              </Link>
            ) : undefined
          }
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <FormError>{error}</FormError>
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          {login_ ? 'Sign in' : 'Continue'}
        </Button>
      </form>

      {!login_ && (
        <p className="mt-5 text-[13px] text-fg-3">
          By creating an account you will be asked to agree to the{' '}
          <Link to="/terms" className="text-fg-2 underline-offset-2 hover:text-fg hover:underline">
            Terms of Service
          </Link>{' '}
          and{' '}
          <Link to="/privacy" className="text-fg-2 underline-offset-2 hover:text-fg hover:underline">
            Privacy Policy
          </Link>
          .
        </p>
      )}

      <p className="mt-8 text-[14px] text-fg-2">
        {login_ ? 'New to MoodyBlues? ' : 'Already have an account? '}
        <Link to={login_ ? '/register' : '/login'} className="text-accent transition-colors hover:text-accent-hover">
          {login_ ? 'Create an account' : 'Sign in'}
        </Link>
      </p>
      {login_ && (
        <p className="mt-2 text-[14px] text-fg-2">
          Invited by someone?{' '}
          <Link to="/invite" state={{ email: email.trim() }} className="text-accent transition-colors hover:text-accent-hover">
            Accept an invitation
          </Link>
        </p>
      )}
    </SignedOutLayout>
  );
}
