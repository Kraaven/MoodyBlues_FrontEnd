import { useState } from 'react';
import { ApiError, errorText } from '../../api/client';

export const REGISTRATION_CLOSED = 'Registration is closed. Ask the administrator for an invite.';

/** Registration answers 403 while it is closed; everything else keeps the server's own message. */
export function registrationError(err: unknown): string {
  if (err instanceof ApiError && err.status === 403) return REGISTRATION_CLOSED;
  return errorText(err, 'Something went wrong. Try again.');
}

/** Busy and error state around one async form action, so each form only writes what it does. */
export function useSubmit() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<void>, describe: (err: unknown) => string = (err) => errorText(err, 'Something went wrong. Try again.')) => {
    setError(null);
    setBusy(true);
    try {
      await action();
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  };

  return { error, setError, busy, run };
}
