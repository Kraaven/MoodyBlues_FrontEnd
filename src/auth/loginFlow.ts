import { apiFetch } from '../api/client';
import type { LoginOtpResponse, SignInRequiredResponse, UserResponse } from '../api/types';

/**
 * The two shapes sign-in can answer with. An administrator with the right password gets 202 and an
 * emailed code (no cookies yet); everyone else gets 200 and is signed in. Kept apart from the React
 * context so the protocol is tested without a browser.
 */
export type LoginResult = { kind: 'signedIn'; user: UserResponse } | { kind: 'code'; email: string; resendAfterSeconds: number };

/** Password reset answers 200 with a session, or (for an administrator) 200 with `signInRequired`: the password changed, sign in. */
export type ResetResult = { kind: 'signedIn'; user: UserResponse } | { kind: 'signInRequired'; email: string };

type Fetcher = typeof apiFetch;

const post = (fetcher: Fetcher, path: string, body: unknown) => fetcher(path, { method: 'POST', body, auth: false });

/** POST /auth/login. A 401, 403 (suspended) or 429 (throttled) is thrown as an ApiError with the server's message. */
export async function requestLogin(email: string, password: string, fetcher: Fetcher = apiFetch): Promise<LoginResult> {
  const res = await post(fetcher, '/auth/login', { email, password });
  const body = (await res.json()) as UserResponse | LoginOtpResponse;
  if (res.status === 202 && 'otpRequired' in body && body.otpRequired) {
    return { kind: 'code', email: body.email, resendAfterSeconds: body.resendAfterSeconds };
  }
  return { kind: 'signedIn', user: body as UserResponse };
}

/** POST /auth/login/verify: the password again with the emailed code; signs in. A wrong or expired code is a 400. */
export async function verifyLoginCode(email: string, password: string, code: string, fetcher: Fetcher = apiFetch): Promise<UserResponse> {
  const res = await post(fetcher, '/auth/login/verify', { email, password, code });
  return (await res.json()) as UserResponse;
}

export async function requestPasswordResetSignIn(email: string, code: string, newPassword: string, fetcher: Fetcher = apiFetch): Promise<ResetResult> {
  const res = await post(fetcher, '/auth/password/reset', { email, code, newPassword });
  const body = (await res.json()) as UserResponse | SignInRequiredResponse;
  if ('signInRequired' in body && body.signInRequired) return { kind: 'signInRequired', email: body.email };
  return { kind: 'signedIn', user: body as UserResponse };
}

export const TERMS_REQUIRED = 'Agree to the Terms of Service and Privacy Policy to continue.';

/**
 * POST /auth/register/verify: the emailed code with the chosen password; signs in. The terms must be
 * accepted (the server refuses otherwise without spending the code); checked here too so no request is wasted.
 */
export async function requestRegistrationVerify(
  email: string,
  code: string,
  password: string,
  acceptTerms: boolean,
  fetcher: Fetcher = apiFetch,
): Promise<UserResponse> {
  if (!acceptTerms) throw new Error(TERMS_REQUIRED);
  const res = await post(fetcher, '/auth/register/verify', { email, code, password, acceptTerms });
  return (await res.json()) as UserResponse;
}

/** POST /auth/invite/accept: an invited person's emailed code, their new password and the terms; signs in. */
export async function requestInviteAccept(
  email: string,
  code: string,
  password: string,
  acceptTerms: boolean,
  fetcher: Fetcher = apiFetch,
): Promise<UserResponse> {
  if (!acceptTerms) throw new Error(TERMS_REQUIRED);
  const res = await post(fetcher, '/auth/invite/accept', { email, code, password, acceptTerms });
  return (await res.json()) as UserResponse;
}

/** Prefill for the invite page from `?email=&code=`; the code is kept to its digits. */
export function inviteParams(params: URLSearchParams): { email: string; code: string } {
  return { email: params.get('email')?.trim() ?? '', code: (params.get('code') ?? '').replace(/\D/g, '').slice(0, 8) };
}
