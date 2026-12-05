import { describe, expect, it, vi } from 'vitest';
import { ApiError, apiFetch } from '../api/client';
import { adminAccess } from './adminGuard';
import { inviteParams, requestInviteAccept, requestLogin, requestPasswordResetSignIn, requestRegistrationVerify, TERMS_REQUIRED, verifyLoginCode } from './loginFlow';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const fetcher = (res: Response) => vi.fn(async () => res) as unknown as typeof apiFetch;

describe('sign-in code step', () => {
  it('a normal sign-in answers 200 and is signed in at once', async () => {
    const result = await requestLogin('a@b.c', 'pw', fetcher(json(200, { userId: '1', email: 'a@b.c', isAdmin: false })));
    expect(result).toEqual({ kind: 'signedIn', user: { userId: '1', email: 'a@b.c', isAdmin: false } });
  });

  it('an administrator gets 202 and the code step, with the resend cooldown', async () => {
    const f = fetcher(json(202, { otpRequired: true, email: 'admin@b.c', resendAfterSeconds: 60 }));
    expect(await requestLogin('admin@b.c', 'pw', f)).toEqual({ kind: 'code', email: 'admin@b.c', resendAfterSeconds: 60 });
    expect(f).toHaveBeenCalledWith('/auth/login', { method: 'POST', body: { email: 'admin@b.c', password: 'pw' }, auth: false });
  });

  it('resend is the same login call again with the kept password', async () => {
    const f = fetcher(json(202, { otpRequired: true, email: 'admin@b.c', resendAfterSeconds: 45 }));
    await requestLogin('admin@b.c', 'pw', f);
    const again = await requestLogin('admin@b.c', 'pw', fetcher(json(202, { otpRequired: true, email: 'admin@b.c', resendAfterSeconds: 45 })));
    expect(again).toMatchObject({ kind: 'code', resendAfterSeconds: 45 });
  });

  it('verifies with email, password and code', async () => {
    const f = fetcher(json(200, { userId: '1', email: 'admin@b.c', isAdmin: true }));
    const user = await verifyLoginCode('admin@b.c', 'pw', '12345678', f);
    expect(user.isAdmin).toBe(true);
    expect(f).toHaveBeenCalledWith('/auth/login/verify', { method: 'POST', body: { email: 'admin@b.c', password: 'pw', code: '12345678' }, auth: false });
  });

  it('shows the server message for throttling and suspension', async () => {
    for (const [status, message] of [
      [429, 'Too many attempts. Try again later.'],
      [403, 'This account has been suspended. Reason: abuse'],
    ] as const) {
      vi.stubGlobal('fetch', vi.fn(async () => json(status, message)));
      await expect(requestLogin('a@b.c', 'pw')).rejects.toMatchObject({ status, message });
      await expect(requestLogin('a@b.c', 'pw')).rejects.toBeInstanceOf(ApiError);
    }
    vi.unstubAllGlobals();
  });

  it('a password reset for an administrator asks to sign in instead', async () => {
    expect(await requestPasswordResetSignIn('admin@b.c', '1', 'new', fetcher(json(200, { signInRequired: true, email: 'admin@b.c' })))).toEqual({ kind: 'signInRequired', email: 'admin@b.c' });
    const ok = await requestPasswordResetSignIn('a@b.c', '1', 'new', fetcher(json(200, { userId: '1', email: 'a@b.c', isAdmin: false })));
    expect(ok.kind).toBe('signedIn');
  });

  it('an admin 403 (wrong re-auth password) never triggers the sign-out handler', async () => {
    const { setUnauthorizedHandler } = await import('../api/client');
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    vi.stubGlobal('fetch', vi.fn(async () => json(403, 'Wrong password.')));
    await expect(apiFetch('/api/admin/settings', { method: 'PUT', body: {} })).rejects.toMatchObject({ status: 403 });
    expect(handler).not.toHaveBeenCalled();
    setUnauthorizedHandler(null);
    vi.unstubAllGlobals();
  });
});

describe('admin route guard', () => {
  const user = (isAdmin: boolean) => ({ userId: '1', email: 'a@b.c', isAdmin });
  it('waits while the session is being checked', () => expect(adminAccess(true, null)).toBe('wait'));
  it('lets an administrator in', () => expect(adminAccess(false, user(true))).toBe('allow'));
  it('sends everyone else home', () => {
    expect(adminAccess(false, user(false))).toBe('deny');
    expect(adminAccess(false, null)).toBe('deny');
  });
});

describe('terms and invitations', () => {
  const user = { userId: '1', email: 'a@b.c', isAdmin: false };

  it('registration verify sends acceptTerms and signs in', async () => {
    const f = fetcher(json(200, user));
    expect(await requestRegistrationVerify('a@b.c', '12345678', 'pw123456', true, f)).toEqual(user);
    expect(f).toHaveBeenCalledWith('/auth/register/verify', { method: 'POST', body: { email: 'a@b.c', code: '12345678', password: 'pw123456', acceptTerms: true }, auth: false });
  });

  it('registration without the terms is refused before any request', async () => {
    const f = fetcher(json(200, user));
    await expect(requestRegistrationVerify('a@b.c', '12345678', 'pw123456', false, f)).rejects.toThrow(TERMS_REQUIRED);
    expect(f).not.toHaveBeenCalled();
  });

  it('accepting an invitation posts email, code, password and terms to /auth/invite/accept', async () => {
    const f = fetcher(json(200, user));
    expect(await requestInviteAccept('a@b.c', '87654321', 'pw123456', true, f)).toEqual(user);
    expect(f).toHaveBeenCalledWith('/auth/invite/accept', { method: 'POST', body: { email: 'a@b.c', code: '87654321', password: 'pw123456', acceptTerms: true }, auth: false });
  });

  it('an invitation needs the terms too, and the server refusals (wrong or used code) surface as errors', async () => {
    const f = fetcher(json(200, user));
    await expect(requestInviteAccept('a@b.c', '87654321', 'pw123456', false, f)).rejects.toThrow(TERMS_REQUIRED);
    expect(f).not.toHaveBeenCalled();
    const refused = vi.fn(async () => {
      throw new ApiError(400, 'That code is wrong or expired.');
    }) as unknown as typeof apiFetch;
    await expect(requestInviteAccept('a@b.c', '00000000', 'pw123456', true, refused)).rejects.toThrow('wrong or expired');
  });

  it('prefills the invite form from the link', () => {
    expect(inviteParams(new URLSearchParams('email=a%40b.c&code=1234%205678'))).toEqual({ email: 'a@b.c', code: '12345678' });
    expect(inviteParams(new URLSearchParams(''))).toEqual({ email: '', code: '' });
  });
});
