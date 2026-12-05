import type { AuthUser } from './context';

/**
 * Whether the admin area may be shown: wait for the session probe, then only to an administrator.
 * (The server checks the role on every admin request; this only keeps everyone else from seeing a
 * page that could not load anything.)
 */
export function adminAccess(isLoading: boolean, user: AuthUser | null): 'wait' | 'allow' | 'deny' {
  if (isLoading) return 'wait';
  return user?.isAdmin ? 'allow' : 'deny';
}
