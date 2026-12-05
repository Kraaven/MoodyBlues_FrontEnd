import { describe, expect, it, vi } from 'vitest';
import { ApiError, apiJson } from './client';
import { deleteConfirmed, deleteProject, PROJECT_BUSY, projectDeleteError, projectNameProblem, renameProject } from './projectActions';

const json = (value: unknown) => vi.fn(async () => value) as unknown as typeof apiJson;

describe('project rename', () => {
  it('PATCHes the trimmed name', async () => {
    const f = json({ id: 'p1' });
    await renameProject('p 1', '  Aperture  ', f);
    expect(f).toHaveBeenCalledWith('/api/projects/p%201', { method: 'PATCH', body: { name: 'Aperture' } });
  });

  it('accepts 1 to 200 characters', () => {
    expect(projectNameProblem('')).not.toBeNull();
    expect(projectNameProblem('   ')).not.toBeNull();
    expect(projectNameProblem('a')).toBeNull();
    expect(projectNameProblem('a'.repeat(200))).toBeNull();
    expect(projectNameProblem('a'.repeat(201))).not.toBeNull();
  });
});

describe('project delete confirmation', () => {
  it('stays off until the exact name is typed', () => {
    expect(deleteConfirmed('', 'Aperture')).toBe(false);
    expect(deleteConfirmed('aperture', 'Aperture')).toBe(false);
    expect(deleteConfirmed('Aperture ', 'Aperture')).toBe(true);
  });

  it('POSTs the typed name to /delete', async () => {
    const f = json({ deletedVersions: 2, deletedSessions: 5, freedBytes: 10 });
    expect(await deleteProject('p1', 'Aperture', f)).toEqual({ deletedVersions: 2, deletedSessions: 5, freedBytes: 10 });
    expect(f).toHaveBeenCalledWith('/api/projects/p1/delete', { method: 'POST', body: { confirmName: 'Aperture' } });
  });

  it('explains a 409 as still recording or compiling, and keeps other messages', () => {
    expect(projectDeleteError(new ApiError(409, 'conflict'))).toBe(PROJECT_BUSY);
    expect(PROJECT_BUSY).toMatch(/recording/);
    expect(PROJECT_BUSY).toMatch(/built/);
    expect(projectDeleteError(new ApiError(400, 'The name does not match.'))).toBe('The name does not match.');
  });
});
