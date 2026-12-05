import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ApiError, apiJson, refreshSession, setUnauthorizedHandler } from '../api/client';
import { queryClient } from '../api/queries';
import type { PendingVerificationResponse, UserResponse } from '../api/types';
import { prefetcher } from '../prefetch/prefetcher';
import { sceneCache } from '../prefetch/sceneCache';
import { AuthContext, type AuthUser } from './context';
import { requestInviteAccept, requestLogin, requestPasswordResetSignIn, requestRegistrationVerify, verifyLoginCode, type LoginResult } from './loginFlow';

/**
 * The signed-in user. The session itself lives in httpOnly cookies (see api/client.ts), so on
 * load the only way to know whether one exists is to ask: GET /auth/me, and if the access cookie
 * has lapsed, one refresh and a second try.
 */
async function probeSession(): Promise<UserResponse | null> {
  const me = () => apiJson<UserResponse>('/auth/me', { auth: false });
  try {
    return await me();
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 401) throw err;
  }
  return (await refreshSession()) ? me() : null;
}

function toUser(response: UserResponse): AuthUser {
  return { userId: response.userId, email: response.email, isAdmin: response.isAdmin === true };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [expired, setExpired] = useState(false);

  const signOut = useCallback((wasExpired: boolean) => {
    setUser(null);
    setExpired(wasExpired);
    queryClient.clear();
    // Cached scenes belong to the signed-in user.
    prefetcher.stop();
    void sceneCache.clear();
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => signOut(true));
    return () => setUnauthorizedHandler(null);
  }, [signOut]);

  useEffect(() => {
    // The embed player is anonymous and never reads the user: skip the probe (and its 401s in the console).
    // /share keeps it, since the owner sees extra controls there.
    if (window.location.pathname.startsWith('/embed/')) {
      setIsLoading(false);
      return;
    }
    probeSession()
      .then((me) => setUser(me ? toUser(me) : null))
      .catch(() => setUser(null))
      .finally(() => setIsLoading(false));
  }, []);

  const accept = useCallback((response: UserResponse) => {
    setExpired(false);
    setUser(toUser(response));
  }, []);

  const login = useCallback(
    async (email: string, password: string): Promise<LoginResult> => {
      const result = await requestLogin(email, password);
      if (result.kind === 'signedIn') accept(result.user);
      return result;
    },
    [accept],
  );

  const verifyLogin = useCallback(
    async (email: string, password: string, code: string) => accept(await verifyLoginCode(email, password, code)),
    [accept],
  );

  const register = useCallback(
    (email: string) => apiJson<PendingVerificationResponse>('/auth/register', { method: 'POST', body: { email }, auth: false }),
    [],
  );

  const verifyRegistration = useCallback(
    async (email: string, code: string, password: string, acceptTerms: boolean) =>
      accept(await requestRegistrationVerify(email, code, password, acceptTerms)),
    [accept],
  );

  const acceptInvite = useCallback(
    async (email: string, code: string, password: string, acceptTerms: boolean) => accept(await requestInviteAccept(email, code, password, acceptTerms)),
    [accept],
  );

  const endSession = useCallback(() => signOut(false), [signOut]);

  const requestPasswordReset = useCallback(
    (email: string) => apiJson<PendingVerificationResponse>('/auth/password/forgot', { method: 'POST', body: { email }, auth: false }),
    [],
  );

  const resetPassword = useCallback(
    async (email: string, code: string, newPassword: string) => {
      const result = await requestPasswordResetSignIn(email, code, newPassword);
      if (result.kind === 'signedIn') accept(result.user);
      return result;
    },
    [accept],
  );

  const logout = useCallback(async () => {
    // Revokes the refresh token and clears both cookies. Sign out locally even if it fails.
    await apiJson<void>('/auth/logout', { method: 'POST', auth: false }).catch(() => undefined);
    signOut(false);
  }, [signOut]);

  const value = useMemo(
    () => ({ user, isLoading, expired, login, verifyLogin, register, verifyRegistration, acceptInvite, adoptSession: accept, endSession, requestPasswordReset, resetPassword, logout }),
    [user, isLoading, expired, login, verifyLogin, register, verifyRegistration, acceptInvite, accept, endSession, requestPasswordReset, resetPassword, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
