import { createContext } from 'react';

import type { PendingVerificationResponse, UserResponse } from '../api/types';
import type { LoginResult, ResetResult } from './loginFlow';

export interface AuthUser {
  userId: string;
  email: string;
  isAdmin: boolean;
}

export interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  /** Set when the user was signed out because their token expired. */
  expired: boolean;
  /** Signs in, or (an administrator) answers that a code was emailed: finish with `verifyLogin`. */
  login: (email: string, password: string) => Promise<LoginResult>;
  /** Completes an administrator's sign-in with the emailed code and the password again. */
  verifyLogin: (email: string, password: string, code: string) => Promise<void>;
  /** Emails a code; does not sign in. Calling it again with the same email resends the code. The password is sent only with the verification. */
  register: (email: string) => Promise<PendingVerificationResponse>;
  /** Completes registration with the emailed code and the chosen password, and signs in. */
  verifyRegistration: (email: string, code: string, password: string, acceptTerms: boolean) => Promise<void>;
  /** Completes an invitation (emailed code, new password, terms) and signs in. */
  acceptInvite: (email: string, code: string, password: string, acceptTerms: boolean) => Promise<void>;
  /** Takes over a session the server just issued (password or email change): the signed-in user is updated. */
  adoptSession: (response: UserResponse) => void;
  /** Ends the session locally after the server already revoked it (sign out everywhere, delete account). */
  endSession: () => void;
  requestPasswordReset: (email: string) => Promise<PendingVerificationResponse>;
  /** Sets a new password with the emailed code and signs in; an administrator's account is not signed in (`signInRequired`). */
  resetPassword: (email: string, code: string, newPassword: string) => Promise<ResetResult>;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
