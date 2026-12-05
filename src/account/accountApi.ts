import { useMutation, useQuery } from '@tanstack/react-query';
import { apiJson, apiUrl } from '../api/client';
import type { AccountResponse, DeleteAccountResult, EmailChangeStarted, UserResponse } from '../api/types';

/**
 * The account API (/api/account). The functions take the fetcher so the request shapes are tested
 * without a browser; the hooks below bind them to the real one.
 */

type Json = typeof apiJson;

export const ACCOUNT_KEY = ['account'] as const;

export const getAccount = (json: Json = apiJson) => json<AccountResponse>('/api/account');

export const changePassword = (currentPassword: string, newPassword: string, json: Json = apiJson) =>
  json<UserResponse>('/api/account/password', { method: 'PUT', body: { currentPassword, newPassword } });

/** Step 1 of an email change: a code goes to the NEW address. 409 is the administrator account. */
export const startEmailChange = (newEmail: string, password: string, json: Json = apiJson) =>
  json<EmailChangeStarted>('/api/account/email', { method: 'POST', body: { newEmail, password } });

/** Step 2: the code from the new address; the session is re-issued for it. */
export const verifyEmailChange = (newEmail: string, code: string, json: Json = apiJson) =>
  json<UserResponse>('/api/account/email/verify', { method: 'POST', body: { newEmail, code } });

export const signOutEverywhere = (json: Json = apiJson) => json<void>('/api/account/sign-out-everywhere', { method: 'POST' });

export const deleteAccount = (password: string, confirmEmail: string, json: Json = apiJson) =>
  json<DeleteAccountResult>('/api/account/delete', { method: 'POST', body: { password, confirmEmail } });

/** The typed confirmation of an account deletion matches the account's email (case does not matter, as with sign-in). */
export function emailMatches(typed: string, email: string): boolean {
  return typed.trim().toLowerCase() === email.trim().toLowerCase();
}

/** A new address is worth sending: it looks like an address and differs from the current one. */
export function newEmailProblem(newEmail: string, current: string): string | null {
  const next = newEmail.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next)) return 'Enter a valid email address.';
  if (next.toLowerCase() === current.trim().toLowerCase()) return 'That is already your email address.';
  return null;
}

/** Where the account export is served. It is a cookie-authenticated GET, so the browser can fetch it itself and write it to disk as it arrives. */
export function exportDownloadUrl(base: (path: string) => string = apiUrl): string {
  return base('/api/account/export');
}

/**
 * Starts the download by pointing a hidden link at the export. The browser streams the zip to disk; nothing is held in memory here.
 * The link opens in its own tab so that an error page (an export already running answers 409) never replaces this one; a
 * download starts without leaving a tab behind.
 */
export function startExportDownload(doc: Document = document): void {
  const link = doc.createElement('a');
  link.href = exportDownloadUrl();
  link.target = '_blank';
  link.rel = 'noopener';
  link.download = '';
  link.hidden = true;
  doc.body.appendChild(link);
  link.click();
  link.remove();
}

export function useAccount() {
  return useQuery({ queryKey: ACCOUNT_KEY, queryFn: () => getAccount() });
}

export function useChangePassword() {
  return useMutation({ mutationFn: (v: { currentPassword: string; newPassword: string }) => changePassword(v.currentPassword, v.newPassword) });
}

export function useStartEmailChange() {
  return useMutation({ mutationFn: (v: { newEmail: string; password: string }) => startEmailChange(v.newEmail, v.password) });
}

export function useVerifyEmailChange() {
  return useMutation({ mutationFn: (v: { newEmail: string; code: string }) => verifyEmailChange(v.newEmail, v.code) });
}
