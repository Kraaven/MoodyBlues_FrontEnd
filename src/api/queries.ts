import { keepPreviousData, QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, apiJson, ApiError } from './client';
import { deleteProject, renameProject } from './projectActions';
import { sharingBody, type ShareExpiryDays, type ShareFlags } from '../share/shareExpiry';
import { onboardingRefetchInterval } from '../shell/onboarding';
import { toApiQuery, versionHash, WAITING, type RecordingsFilter } from '../pages/project/recordingsFilter';
import {
  CHANGING_STATUSES,
  type BulkDeleteResponse,
  type DeleteResponse,
  type Note,
  type NotificationSettings,
  type NotifyOnReplay,
  type OnboardingResponse,
  type ProjectSessionsPage,
  type ProjectDetail,
  type ProjectSummary,
  type PinResponse,
  type RecordingStateResponse,
  type RotatedKeyResponse,
  type SceneDetail,
  type SessionDetail,
  type SessionSummary,
  type ShareSettingsResponse,
  type SharedSessionResponse,
  type SharingResponse,
} from './types';

/**
 * Server state, through TanStack Query: cached per resource, refreshed in
 * the background, polled only while something can change (and never in a hidden tab, which is
 * TanStack's default), and invalidated by the mutations that change it.
 */

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
      refetchOnWindowFocus: true,
    },
  },
});

const enc = encodeURIComponent;
const scenePath = (projectId: string, sceneId: string) => `/api/projects/${enc(projectId)}/scenes/${enc(sceneId)}`;

export const keys = {
  projects: ['projects'] as const,
  project: (projectId: string) => ['project', projectId] as const,
  scene: (projectId: string, sceneId: string) => ['scene', projectId, sceneId] as const,
  sessions: (projectId: string, sceneId: string, filter: SessionFilter) => ['sessions', projectId, sceneId, filter] as const,
  sceneSessions: (projectId: string, sceneId: string) => ['sessions', projectId, sceneId] as const,
  session: (sessionId: string) => ['session', sessionId] as const,
  shared: (token: string) => ['share', token] as const,
  onboarding: (projectId: string) => ['onboarding', projectId] as const,
  notifications: (projectId: string) => ['notifications', projectId] as const,
  projectSessions: (projectId: string, query: string) => ['sessions', 'project', projectId, query] as const,
  notes: (sessionId: string) => ['notes', sessionId] as const,
};

type SessionFilter = { version: number } | { awaitingScene: true };

const FAST_POLL_MS = 5_000;
const SLOW_POLL_MS = 30_000;

// ---- Projects ---------------------------------------------------------------------------------

/** Query options for the project list, shared by the hook and the background prefetcher. */
export function projectsQuery() {
  return { queryKey: keys.projects, queryFn: () => apiJson<ProjectSummary[]>('/api/projects') };
}

export function useProjects() {
  return useQuery(projectsQuery());
}

/** Query options for one project, shared by the hook and by pages that load several at once. */
export function projectQuery(projectId: string) {
  return { queryKey: keys.project(projectId), queryFn: () => apiJson<ProjectDetail>(`/api/projects/${enc(projectId)}`) };
}

export function useProject(projectId: string | undefined) {
  return useQuery({
    ...projectQuery(projectId ?? ''),
    enabled: Boolean(projectId),
    refetchInterval: 15_000,
  });
}

export function useCreateProject() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => apiJson<ProjectSummary>('/api/projects', { method: 'POST', body: { name } }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.projects }),
  });
}

export function useRenameProject(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => renameProject(projectId, name),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: keys.project(projectId) });
      void client.invalidateQueries({ queryKey: keys.projects });
    },
  });
}

/** Deletes the project with everything in it. The typed name is checked again by the server; a 409 means a session is still recording or compiling. */
export function useDeleteProject(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (confirmName: string) => deleteProject(projectId, confirmName),
    onSuccess: () => {
      client.removeQueries({ queryKey: keys.project(projectId) });
      void client.invalidateQueries({ queryKey: keys.projects });
    },
  });
}

/** The two project keys. Rotating one replaces it at once; the old key is refused from then on. */
export type ProjectKeyKind = 'record' | 'upload';

export function useRotateKey(projectId: string, kind: ProjectKeyKind) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiJson<RotatedKeyResponse>(`/api/projects/${enc(projectId)}/${kind}-key`, { method: 'POST' }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: keys.project(projectId) });
      void client.invalidateQueries({ queryKey: keys.projects });
    },
  });
}

/** Pauses or resumes recording: while paused, new sessions are refused at the handshake. */
export function useSetRecordingPaused(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (paused: boolean) => apiJson<RecordingStateResponse>(`/api/projects/${enc(projectId)}/recording`, { method: 'PUT', body: { paused } }),
    onSuccess: ({ recordingPaused }) => {
      client.setQueryData<ProjectDetail>(keys.project(projectId), (old) => (old ? { ...old, recordingPaused } : old));
      void client.invalidateQueries({ queryKey: keys.project(projectId) });
      void client.invalidateQueries({ queryKey: keys.projects });
    },
  });
}

/** Saves a project's share defaults (null: back to the built-in default). New links copy them when first made public. */
export function useSetShareDefaults(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (settings: unknown) =>
      apiJson<ShareSettingsResponse>(`/api/projects/${enc(projectId)}/share-defaults`, { method: 'PUT', body: { settings } }),
    onSuccess: ({ settings }) => {
      client.setQueryData<ProjectDetail>(keys.project(projectId), (old) => (old ? { ...old, shareDefaults: settings } : old));
      void client.invalidateQueries({ queryKey: keys.project(projectId) });
    },
  });
}

/** The getting-started checklist. It asks again every few seconds until every step is done, and not at all in a hidden tab. */
export function useOnboarding(projectId: string | undefined) {
  return useQuery({
    queryKey: keys.onboarding(projectId ?? ''),
    queryFn: () => apiJson<OnboardingResponse>(`/api/projects/${enc(projectId!)}/onboarding`),
    enabled: Boolean(projectId),
    staleTime: 0,
    refetchInterval: (query) => onboardingRefetchInterval(query.state.data),
  });
}

/** When this project emails its owner about replays. */
export function useNotificationSettings(projectId: string | undefined) {
  return useQuery({
    queryKey: keys.notifications(projectId ?? ''),
    queryFn: () => apiJson<NotificationSettings>(`/api/projects/${enc(projectId!)}/notifications`),
    enabled: Boolean(projectId),
  });
}

export function useSetNotificationSettings(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (notifyOnReplay: NotifyOnReplay) =>
      apiJson<NotificationSettings>(`/api/projects/${enc(projectId)}/notifications`, { method: 'PUT', body: { notifyOnReplay } }),
    onSuccess: (saved) => client.setQueryData(keys.notifications(projectId), saved),
  });
}

// ---- Scenes -----------------------------------------------------------------------------------

export function useScene(projectId: string | undefined, sceneId: string | undefined) {
  return useQuery({
    queryKey: keys.scene(projectId ?? '', sceneId ?? ''),
    queryFn: () => apiJson<SceneDetail>(scenePath(projectId!, sceneId!)),
    enabled: Boolean(projectId && sceneId),
    // A processing version, or sessions waiting for an upload, can change without the user.
    refetchInterval: (query) => {
      const scene = query.state.data;
      if (!scene) return false;
      const processing = [scene.current, ...scene.archived].some(
        (v) => v && (v.processingStatus === 'Pending' || v.processingStatus === 'Processing'),
      );
      return processing || scene.awaitingSceneSessionCount > 0 ? FAST_POLL_MS : SLOW_POLL_MS;
    },
  });
}

function invalidateScene(client: QueryClient, projectId: string, sceneId: string) {
  void client.invalidateQueries({ queryKey: keys.scene(projectId, sceneId) });
  void client.invalidateQueries({ queryKey: keys.sceneSessions(projectId, sceneId) });
  void client.invalidateQueries({ queryKey: ['project'] });
  void client.invalidateQueries({ queryKey: keys.projects });
}

export function useRenameScene(projectId: string, sceneId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (displayName: string) =>
      apiJson<unknown>(scenePath(projectId, sceneId), { method: 'PATCH', body: { displayName } }),
    onSuccess: () => invalidateScene(client, projectId, sceneId),
  });
}

export function useDeleteScene(projectId: string, sceneId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiJson<DeleteResponse>(scenePath(projectId, sceneId), { method: 'DELETE' }),
    onSuccess: () => {
      client.removeQueries({ queryKey: keys.scene(projectId, sceneId) });
      client.removeQueries({ queryKey: keys.sceneSessions(projectId, sceneId) });
      void client.invalidateQueries({ queryKey: ['project'] });
      void client.invalidateQueries({ queryKey: keys.projects });
    },
  });
}

export function useDeleteVersion(projectId: string, sceneId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (version: number) =>
      apiJson<DeleteResponse>(`${scenePath(projectId, sceneId)}/versions/${version}`, { method: 'DELETE' }),
    onSuccess: () => invalidateScene(client, projectId, sceneId),
  });
}

export function useDeleteArchive(projectId: string, sceneId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiJson<DeleteResponse>(`${scenePath(projectId, sceneId)}/archive`, { method: 'DELETE' }),
    onSuccess: () => invalidateScene(client, projectId, sceneId),
  });
}

/** The URL path of a scene version's GLB (no hash = current version). */
export function sceneFilePath(projectId: string, sceneId: string, hash?: string): string {
  return `${scenePath(projectId, sceneId)}/file${hash ? `?hash=${enc(hash)}` : ''}`;
}

// ---- Sessions ---------------------------------------------------------------------------------

/** Query options for a scene's sessions in one version, or those waiting for a scene. */
export function sessionsQuery(projectId: string, sceneId: string, filter: SessionFilter) {
  return {
    queryKey: keys.sessions(projectId, sceneId, filter),
    queryFn: () => {
      const query = 'version' in filter ? `?version=${filter.version}` : '?awaitingScene=true';
      return apiJson<SessionSummary[]>(`${scenePath(projectId, sceneId)}/sessions${query}`);
    },
  };
}

export function useSessions(projectId: string | undefined, sceneId: string | undefined, filter: SessionFilter | null) {
  return useQuery({
    ...sessionsQuery(projectId ?? '', sceneId ?? '', filter ?? { version: 0 }),
    enabled: Boolean(projectId && sceneId && filter),
    refetchInterval: (query) =>
      query.state.data?.some((s) => CHANGING_STATUSES.has(s.status)) ? FAST_POLL_MS : SLOW_POLL_MS,
  });
}

/** True while a row can still change by itself (a session being recorded or its replay built), so the list should keep refreshing. */
export function hasLiveSessions(items: readonly { status: string }[] | undefined): boolean {
  return Boolean(items?.some((s) => s.status === 'Recording' || s.status === 'Queued' || s.status === 'Compiling'));
}

/**
 * One page of the recordings of one version of a scene (or those waiting for an upload of it). Waits until the scene's
 * detail has resolved the version number to its hash. Refreshes every few seconds while any row is live (never in a hidden tab).
 */
export function useProjectSessions(projectId: string | undefined, filter: RecordingsFilter, scene: SceneDetail | undefined) {
  const hash = versionHash(scene, filter.version);
  const query = toApiQuery(filter, hash);
  return useQuery({
    queryKey: keys.projectSessions(projectId ?? '', query),
    queryFn: () => apiJson<ProjectSessionsPage>(`/api/projects/${enc(projectId!)}/sessions${query}`),
    enabled: Boolean(projectId && filter.sceneId && (hash || filter.version === WAITING)),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (hasLiveSessions(q.state.data?.items) ? FAST_POLL_MS : false),
  });
}

/** Deletes several sessions at once. The server skips (and says why) those it cannot delete yet. */
export function useBulkDeleteSessions(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (sessionIds: string[]) =>
      apiJson<BulkDeleteResponse>(`/api/projects/${enc(projectId)}/sessions/delete`, { method: 'POST', body: { sessionIds } }),
    onSuccess: (result) => {
      for (const id of result.deleted) client.removeQueries({ queryKey: keys.session(id) });
      void client.invalidateQueries({ queryKey: ['sessions'] });
      void client.invalidateQueries({ queryKey: ['scene'] });
      void client.invalidateQueries({ queryKey: ['project'] });
      void client.invalidateQueries({ queryKey: keys.projects });
    },
  });
}

export function useSession(sessionId: string | undefined) {
  return useQuery({
    queryKey: keys.session(sessionId ?? ''),
    queryFn: () => apiJson<SessionDetail>(`/api/sessions/${enc(sessionId!)}`),
    enabled: Boolean(sessionId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status && CHANGING_STATUSES.has(status) ? 4_000 : false;
    },
  });
}

/** An anonymous visitor's view of a public session. A bad, private or reset token is a 404. */
export function useSharedSession(token: string | undefined) {
  return useQuery({
    queryKey: keys.shared(token ?? ''),
    queryFn: () => apiJson<SharedSessionResponse>(`/api/share/${enc(token!)}`),
    enabled: Boolean(token),
    refetchInterval: (query) => {
      const status = query.state.data?.session.status;
      return status && CHANGING_STATUSES.has(status) ? 4_000 : false;
    },
  });
}

/** Writes a sharing change into the session's detail and refreshes the lists that show the Public badge. */
function applySharing(client: QueryClient, sessionId: string, sharing: SharingResponse) {
  client.setQueryData<SessionDetail>(keys.session(sessionId), (old) => (old ? { ...old, ...sharing } : old));
  void client.invalidateQueries({ queryKey: keys.session(sessionId) });
  void client.invalidateQueries({ queryKey: ['sessions'] });
}

export function useSetSharing(sessionId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: { isPublic: boolean; expiresInDays?: ShareExpiryDays } & ShareFlags) =>
      apiJson<SharingResponse>(`/api/sessions/${enc(sessionId)}/sharing`, {
        method: 'PUT',
        body: sharingBody(change.isPublic, change.expiresInDays, { includeNotes: change.includeNotes, allowEmbed: change.allowEmbed }),
      }),
    onSuccess: (sharing) => applySharing(client, sessionId, sharing),
  });
}

/** Keeps or un-keeps a session: a kept one is exempt from the retention job. */
export function useSetPinned() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { sessionId: string; pinned: boolean }) =>
      apiJson<PinResponse>(`/api/sessions/${enc(v.sessionId)}/pin`, { method: 'PUT', body: { pinned: v.pinned } }),
    onSuccess: (pin, v) => {
      client.setQueryData<SessionDetail>(keys.session(v.sessionId), (old) => (old ? { ...old, ...pin } : old));
      void client.invalidateQueries({ queryKey: ['sessions'] });
      void client.invalidateQueries({ queryKey: keys.session(v.sessionId) });
    },
  });
}

/** Replaces the share token: the old link stops working at once. */
export function useResetShare(sessionId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiJson<SharingResponse>(`/api/sessions/${enc(sessionId)}/sharing/reset`, { method: 'POST' }),
    onSuccess: (sharing) => applySharing(client, sessionId, sharing),
  });
}

/** Saves what visitors of one link get (null: the project's defaults apply, as if never edited). */
export function useSetShareSettings(sessionId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (settings: unknown) =>
      apiJson<ShareSettingsResponse>(`/api/sessions/${enc(sessionId)}/share-settings`, { method: 'PUT', body: { settings } }),
    onSuccess: ({ settings }) => {
      client.setQueryData<SessionDetail>(keys.session(sessionId), (old) => (old ? { ...old, shareSettings: settings } : old));
      void client.invalidateQueries({ queryKey: keys.session(sessionId) });
    },
  });
}

function invalidateSessions(client: QueryClient, sessionId: string) {
  void client.invalidateQueries({ queryKey: keys.session(sessionId) });
  void client.invalidateQueries({ queryKey: ['sessions'] });
  void client.invalidateQueries({ queryKey: ['scene'] });
}

export function useRecompileSession() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) => apiJson<void>(`/api/sessions/${enc(sessionId)}/recompile`, { method: 'POST' }),
    onSuccess: (_data, sessionId) => invalidateSessions(client, sessionId),
  });
}

export function useDeleteSession() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) => apiJson<void>(`/api/sessions/${enc(sessionId)}`, { method: 'DELETE' }),
    onSuccess: (_data, sessionId) => {
      client.removeQueries({ queryKey: keys.session(sessionId) });
      invalidateSessions(client, sessionId);
    },
  });
}

// ---- Notes -------------------------------------------------------------------------------------

const notesPath = (sessionId: string) => `/api/sessions/${enc(sessionId)}/notes`;

/** The owner's notes on a session, by time. */
export function useNotes(sessionId: string | undefined) {
  return useQuery({
    queryKey: keys.notes(sessionId ?? ''),
    queryFn: () => apiJson<Note[]>(notesPath(sessionId!)),
    enabled: Boolean(sessionId),
  });
}

function sortNotes(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => a.timeSec - b.timeSec || a.createdAtUtc.localeCompare(b.createdAtUtc));
}

export function useAddNote(sessionId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (note: { timeSec: number; text: string }) => apiJson<Note>(notesPath(sessionId), { method: 'POST', body: note }),
    onSuccess: (added) => client.setQueryData<Note[]>(keys.notes(sessionId), (old) => sortNotes([...(old ?? []), added])),
  });
}

export function useEditNote(sessionId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (note: { id: string; timeSec: number; text: string }) =>
      apiJson<Note>(`${notesPath(sessionId)}/${enc(note.id)}`, { method: 'PUT', body: { timeSec: note.timeSec, text: note.text } }),
    onSuccess: (saved) => client.setQueryData<Note[]>(keys.notes(sessionId), (old) => sortNotes((old ?? []).map((n) => (n.id === saved.id ? saved : n)))),
  });
}

export function useDeleteNote(sessionId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (noteId: string) => apiJson<void>(`${notesPath(sessionId)}/${enc(noteId)}`, { method: 'DELETE' }),
    onSuccess: (_data, noteId) => client.setQueryData<Note[]>(keys.notes(sessionId), (old) => (old ?? []).filter((n) => n.id !== noteId)),
  });
}

/** Saves an authenticated download to disk (through fetch, so a refresh can happen first if needed). */
export async function saveDownload(path: string, filename: string): Promise<void> {
  const res = await apiFetch(path);
  const url = URL.createObjectURL(await res.blob());
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }
}
