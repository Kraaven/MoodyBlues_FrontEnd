import { describe, expect, it, vi } from 'vitest';
import { apiJson } from '../api/client';
import {
  changePassword,
  deleteAccount,
  emailMatches,
  exportDownloadUrl,
  newEmailProblem,
  startEmailChange,
  startExportDownload,
  verifyEmailChange,
} from './accountApi';
import { perItemLimits, usageRows } from './usage';

const json = (value: unknown) => vi.fn(async () => value) as unknown as typeof apiJson;

describe('email change', () => {
  it('step 1 posts the new address and the password, and returns the resend cooldown', async () => {
    const f = json({ email: 'new@b.c', resendAfterSeconds: 60 });
    expect(await startEmailChange('new@b.c', 'pw', f)).toEqual({ email: 'new@b.c', resendAfterSeconds: 60 });
    expect(f).toHaveBeenCalledWith('/api/account/email', { method: 'POST', body: { newEmail: 'new@b.c', password: 'pw' } });
  });

  it('step 2 posts the code with the new address', async () => {
    const f = json({ userId: '1', email: 'new@b.c', isAdmin: false });
    await verifyEmailChange('new@b.c', '12345678', f);
    expect(f).toHaveBeenCalledWith('/api/account/email/verify', { method: 'POST', body: { newEmail: 'new@b.c', code: '12345678' } });
  });

  it('refuses a malformed or unchanged address before asking the server', () => {
    expect(newEmailProblem('nope', 'a@b.c')).not.toBeNull();
    expect(newEmailProblem('A@B.C', 'a@b.c')).toMatch(/already/);
    expect(newEmailProblem('new@b.c', 'a@b.c')).toBeNull();
  });
});

describe('password and delete requests', () => {
  it('change password sends both passwords', async () => {
    const f = json({ userId: '1', email: 'a@b.c', isAdmin: false });
    await changePassword('old', 'newpass12', f);
    expect(f).toHaveBeenCalledWith('/api/account/password', { method: 'PUT', body: { currentPassword: 'old', newPassword: 'newpass12' } });
  });

  it('delete sends the password and the typed email', async () => {
    const f = json({ deletedVersions: 0, deletedSessions: 0, freedBytes: 0 });
    await deleteAccount('pw', 'a@b.c', f);
    expect(f).toHaveBeenCalledWith('/api/account/delete', { method: 'POST', body: { password: 'pw', confirmEmail: 'a@b.c' } });
  });

  it('the typed confirmation matches the email regardless of case and spaces', () => {
    expect(emailMatches(' A@B.c ', 'a@b.c')).toBe(true);
    expect(emailMatches('x@b.c', 'a@b.c')).toBe(false);
    expect(emailMatches('', 'a@b.c')).toBe(false);
  });
});

describe('export', () => {
  it('is the API address of the export, so the browser can stream it to disk itself', () => {
    expect(exportDownloadUrl((path) => `https://api.test${path}`)).toBe('https://api.test/api/account/export');
  });

  it('starts it with a hidden link that opens in its own tab', () => {
    const link = { click: vi.fn(), remove: vi.fn(), hidden: false, href: '', target: '', rel: '', download: 'unset' };
    const body = { appendChild: vi.fn() };
    startExportDownload({ createElement: () => link, body } as unknown as Document);
    expect(link.href).toMatch(/\/api\/account\/export$/);
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener');
    expect(link.hidden).toBe(true);
    expect(body.appendChild).toHaveBeenCalledWith(link);
    expect(link.click).toHaveBeenCalledTimes(1);
    expect(link.remove).toHaveBeenCalledTimes(1);
  });
});

describe('usage rows', () => {
  const account = {
    usage: { projects: 4, storageBytes: 1024 ** 3, recordingSessions: 0, sessionsToday: 10, recordedBytesToday: 0 },
    limits: {
      storageBytes: 2 * 1024 ** 3,
      maxProjects: 5,
      maxConcurrentRecordings: 0,
      maxSessionsPerDay: 100,
      maxRecordedBytesPerDay: 0,
      maxSessionMinutes: 360,
      maxSessionBytes: 0,
      maxSceneUploadBytes: 512 * 1024 ** 2,
      maxRevisionsPerScene: 200,
      retentionDays: 0,
    },
  };

  it('computes fractions and treats 0 as no limit', () => {
    const rows = usageRows(account);
    expect(rows.find((r) => r.label === 'Storage')?.fraction).toBe(0.5);
    expect(rows.find((r) => r.label === 'Projects')).toMatchObject({ used: '4', limit: '5', fraction: 0.8 });
    expect(rows.find((r) => r.label === 'Recordings in progress')).toMatchObject({ limit: null, fraction: null });
  });

  it('retention 0 reads as forever', () => {
    expect(perItemLimits(account.limits).find((l) => l.label === 'Recordings are kept')?.value).toBe('Forever');
    expect(perItemLimits({ ...account.limits, retentionDays: 90 }).find((l) => l.label === 'Recordings are kept')?.value).toBe('90 days');
  });
});
