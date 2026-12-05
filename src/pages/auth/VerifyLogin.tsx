import { useState } from 'react';
import type { FormEvent } from 'react';
import { useAuth } from '../../auth/useAuth';
import { Button } from '../../ui/Button';
import { CodeField } from '../../ui/CodeField';
import { FormError } from '../../ui/Field';
import { ResendCode } from './ResendCode';
import { useSubmit } from './useSubmit';

interface VerifyLoginProps {
  email: string;
  /** The password typed on the sign-in form, kept in memory only: the code is checked together with it. */
  password: string;
  resendAfterSeconds: number;
  onBack: () => void;
}

/** Step 2 of an administrator's sign-in: the emailed code. Success signs in. */
export function VerifyLogin({ email, password, resendAfterSeconds, onBack }: VerifyLoginProps) {
  const { login, verifyLogin } = useAuth();
  const [code, setCode] = useState('');
  const { error, busy, run } = useSubmit();

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void run(() => verifyLogin(email, password, code));
  };

  // A new code is a new sign-in attempt with the kept password.
  const resend = async () => {
    const result = await login(email, password);
    return result.kind === 'code' ? result.resendAfterSeconds : 0;
  };

  return (
    <>
      <h1 className="display text-[34px] leading-10 text-fg">Check your email</h1>
      <p className="mt-2 text-[15px] text-fg-2">
        We sent a code to <span className="break-all text-fg">{email}</span>.
      </p>

      <form onSubmit={onSubmit} className="mt-9 space-y-6">
        <CodeField autoFocus value={code} onChange={setCode} />
        <FormError>{error}</FormError>
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          Verify and sign in
        </Button>
      </form>

      <div className="mt-6 flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <ResendCode initialSeconds={resendAfterSeconds} onResend={resend} />
        <button
          type="button"
          onClick={() => {
            setCode('');
            onBack();
          }}
          className="text-[14px] text-fg-2 transition-colors hover:text-fg"
        >
          Back to sign in
        </button>
      </div>
    </>
  );
}
