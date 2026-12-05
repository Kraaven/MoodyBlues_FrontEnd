import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiJson } from './client';
import type {
  AdminAuditQuery,
  AdminJobs,
  AdminOverview,
  AdminSettings,
  AdminSettingsBody,
  AdminUserDetail,
  AdminUserListItem,
  AdminUsersQuery,
  AuditEntry,
  DeleteAccountResponse,
  InvitedUser,
  LimitsBody,
  Page,
} from './types';

/**
 * The admin API (/api/admin). Administrators only: the server answers 403 to anyone else, and also 403 (never 401)
 * when a password asked for again is wrong, so the 401 refresh and sign-out logic in client.ts is not triggered by it.
 */

const enc = encodeURIComponent;
const BASE = '/api/admin';

export const adminKeys = {
  all: ['admin'] as const,
  overview: ['admin', 'overview'] as const,
  users: (query: AdminUsersQuery) => ['admin', 'users', query] as const,
  usersAll: ['admin', 'users'] as const,
  user: (id: string) => ['admin', 'user', id] as const,
  settings: ['admin', 'settings'] as const,
  jobs: ['admin', 'jobs'] as const,
  audit: (query: AdminAuditQuery) => ['admin', 'audit', query] as const,
};

/** A query string from the given values, leaving out the empty ones. */
export function queryString(values: Record<string, string | number | undefined>): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === '') continue;
    parts.push(`${enc(key)}=${enc(String(value))}`);
  }
  return parts.length > 0 ? `?${parts.join('&')}` : '';
}

export function useAdminOverview() {
  return useQuery({ queryKey: adminKeys.overview, queryFn: () => apiJson<AdminOverview>(`${BASE}/overview`), refetchInterval: 30_000 });
}

export function useAdminUsers(query: AdminUsersQuery) {
  return useQuery({
    queryKey: adminKeys.users(query),
    queryFn: () => apiJson<Page<AdminUserListItem>>(`${BASE}/users${queryString({ ...query })}`),
    placeholderData: keepPreviousData,
  });
}

/** Invites an account: the server creates it and emails the person a code. */
export function useInviteUser() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (email: string) => apiJson<InvitedUser>(`${BASE}/users`, { method: 'POST', body: { email } }),
    onSuccess: () => client.invalidateQueries({ queryKey: adminKeys.usersAll }),
  });
}

/** Sends an invited account a new invitation (and code). 409: they already accepted; 429: too soon, or the day's cap. */
export function useReinviteUser(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiJson<InvitedUser>(`${BASE}/users/${enc(id)}/reinvite`, { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: adminKeys.user(id) }),
  });
}

export function useAdminUser(id: string | undefined) {
  return useQuery({ queryKey: adminKeys.user(id ?? ''), enabled: Boolean(id), queryFn: () => apiJson<AdminUserDetail>(`${BASE}/users/${enc(id ?? '')}`) });
}

/** After a change to one account: its detail and every list that shows it. */
function useRefreshAccount(id: string) {
  const client = useQueryClient();
  return () => Promise.all([client.invalidateQueries({ queryKey: adminKeys.user(id) }), client.invalidateQueries({ queryKey: adminKeys.usersAll }), client.invalidateQueries({ queryKey: adminKeys.overview })]);
}

export function useSetUserLimits(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: LimitsBody) => apiJson<AdminUserDetail>(`${BASE}/users/${enc(id)}/limits`, { method: 'PUT', body }),
    onSuccess: (detail) => {
      client.setQueryData(adminKeys.user(id), detail);
      void client.invalidateQueries({ queryKey: adminKeys.usersAll });
    },
  });
}

export function useSuspendUser(id: string) {
  const refresh = useRefreshAccount(id);
  return useMutation({
    mutationFn: (reason: string) => apiJson<AdminUserListItem>(`${BASE}/users/${enc(id)}/suspend`, { method: 'POST', body: { reason } }),
    onSuccess: refresh,
  });
}

export function useUnsuspendUser(id: string) {
  const refresh = useRefreshAccount(id);
  return useMutation({
    mutationFn: () => apiJson<AdminUserListItem>(`${BASE}/users/${enc(id)}/unsuspend`, { method: 'POST' }),
    onSuccess: refresh,
  });
}

/** Deletes the account and everything it owns. The admin's own password is asked for again (a wrong one is a 403). */
export function useDeleteUser(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (password: string) => apiJson<DeleteAccountResponse>(`${BASE}/users/${enc(id)}/delete`, { method: 'POST', body: { password } }),
    onSuccess: () => {
      client.removeQueries({ queryKey: adminKeys.user(id) });
      void client.invalidateQueries({ queryKey: adminKeys.usersAll });
      void client.invalidateQueries({ queryKey: adminKeys.overview });
    },
  });
}

export function useAdminSettings() {
  return useQuery({ queryKey: adminKeys.settings, queryFn: () => apiJson<AdminSettings>(`${BASE}/settings`) });
}

export function useSaveAdminSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: AdminSettingsBody) => apiJson<AdminSettings>(`${BASE}/settings`, { method: 'PUT', body }),
    onSuccess: (settings) => {
      client.setQueryData(adminKeys.settings, settings);
      // Defaults feed every account's "default" column.
      void client.invalidateQueries({ queryKey: ['admin', 'user'] });
      void client.invalidateQueries({ queryKey: adminKeys.usersAll });
    },
  });
}

export function useAdminJobs() {
  return useQuery({ queryKey: adminKeys.jobs, queryFn: () => apiJson<AdminJobs>(`${BASE}/jobs`), refetchInterval: 15_000 });
}

export function useRetrySession() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) => apiJson<void>(`${BASE}/jobs/sessions/${enc(sessionId)}/retry`, { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: adminKeys.jobs }),
  });
}

export function useRetryScene() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (scene: { projectId: string; sceneId: string; hash: string }) =>
      apiJson<void>(`${BASE}/jobs/scenes/${enc(scene.projectId)}/${enc(scene.sceneId)}/${enc(scene.hash)}/retry`, { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: adminKeys.jobs }),
  });
}

/** The audit request path. `actor` and `account` are account IDs, never emails. */
export function auditPath(query: AdminAuditQuery): string {
  return `${BASE}/audit${queryString({ ...query })}`;
}

export function useAdminAudit(query: AdminAuditQuery) {
  return useQuery({
    queryKey: adminKeys.audit(query),
    queryFn: () => apiJson<Page<AuditEntry>>(auditPath(query)),
    placeholderData: keepPreviousData,
  });
}
