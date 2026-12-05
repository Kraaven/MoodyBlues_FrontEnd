import { ApiError, apiJson } from './client';
import type { DeleteResponse, ProjectSummary } from './types';

type Json = typeof apiJson;

const path = (projectId: string) => `/api/projects/${encodeURIComponent(projectId)}`;

export const MAX_PROJECT_NAME = 200;

/** A project name is 1 to 200 characters after trimming. Null when fine. */
export function projectNameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed === '') return 'Enter a name.';
  if (trimmed.length > MAX_PROJECT_NAME) return `Use at most ${MAX_PROJECT_NAME} characters.`;
  return null;
}

export const renameProject = (projectId: string, name: string, json: Json = apiJson) =>
  json<ProjectSummary>(path(projectId), { method: 'PATCH', body: { name: name.trim() } });

/** Deleting needs the project's exact name typed in; the button stays off until it matches. */
export function deleteConfirmed(typed: string, projectName: string): boolean {
  return typed.trim() === projectName.trim() && projectName.trim() !== '';
}

export const deleteProject = (projectId: string, confirmName: string, json: Json = apiJson) =>
  json<DeleteResponse>(`${path(projectId)}/delete`, { method: 'POST', body: { confirmName: confirmName.trim() } });

export const PROJECT_BUSY = 'This project still has a recording in progress or a replay being built. Wait for it to finish, then delete it.';

/** The message for a failed delete: 409 is a session still recording or compiling. */
export function projectDeleteError(err: unknown): string {
  if (err instanceof ApiError && err.status === 409) return PROJECT_BUSY;
  return err instanceof Error ? err.message : 'The project could not be deleted. Try again.';
}
