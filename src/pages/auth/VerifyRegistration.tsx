import { useState } from 'react';
import type { FormEvent } from 'react';
import { useAuth } from '../../auth/useAuth';
import { Button } from '../../ui/Button';
import { CodeField } from '../../ui/CodeField';
import { Field, FormError } from '../../ui/Field';
import { ResendCode } from './ResendCode';
import { TermsAgreement } from '../legal/TermsAgreement';
import { registrationError, useSubmit } from './useSubmit';

interface VerifyRegistrationProps {
  email: string;
  /** The password typed on the form, kept in memory only. Empty when it is gone (the user is asked again). */
  password: string;
  resendAfterSeconds: number;
  onChangeEmail: () => void;
}

/** Step 2 of sign-up: the account exists only once the emailed code is entered; success signs in. */
export function VerifyRegistration({ email, password: remembered, resendAfterSeconds, onChangeEmail }: VerifyRegistrationProps) {
  const { register, verifyRegistration } = useAuth();
  const [code, setCode] = useState('');
  const [typed, setTyped] = useState('');
  const [agreed, setAgreed] = useState(false);
  const password = remembered || typed;
  const { error, busy, run } = useSubmit();

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void run(() => verifyRegistration(email, code, password, agreed), registrationError);
  };

  // The server treats a repeat registration as "send another code".
  const resend = async () => (await register(email)).resendAfterSeconds;

  return (
    <>
      <h1 className="display text-[34px] leading-10 text-fg">Check your email</h1>
      <p className="mt-2 text-[15px] text-fg-2">
        We sent a 8-digit code to <span className="break-all text-fg">{email}</span>.
      </p>

      <form onSubmit={onSubmit} className="mt-9 space-y-6">
        <CodeField autoFocus value={code} onChange={setCode} />
        {!remembered && (
          <Field
            label="Password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            hint="The password for your new account. At least 8 characters."
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
        )}
        <TermsAgreement checked={agreed} onChange={setAgreed} />
        <FormError>{error}</FormError>
        <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!agreed}>
          Verify and create account
        </Button>
      </form>

      <div className="mt-6 flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <ResendCode initialSeconds={resendAfterSeconds} onResend={resend} />
        <button
          type="button"
          onClick={() => {
            setCode('');
            setTyped('');
            onChangeEmail();
          }}
          className="text-[14px] text-fg-2 transition-colors hover:text-fg"
        >
          Use a different email
        </button>
      </div>
    </>
  );
}
