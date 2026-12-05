import { describe, expect, it } from 'vitest';
import type { AdminSettings, AdminUserDetail, LimitEntry, LimitKey } from '../api/types';
import { buildLimitsBody, buildSettingsBody, formatLimit, formFromDetail, LIMIT_FIELDS, limitsChanged, parseField, settingsForm, toFieldState, UNIT_BYTES, usageFraction } from './limits';

const GB = UNIT_BYTES.GB;
const MB = UNIT_BYTES.MB;

function detail(overrides: Partial<Record<LimitKey, number | null>> = {}, note: string | null = null): Pick<AdminUserDetail, 'limits' | 'note'> {
  const limits = Object.fromEntries(LIMIT_FIELDS.map((f) => [f.key, { default: 10, override: overrides[f.key] ?? null, effective: 10 } satisfies LimitEntry])) as Record<LimitKey, LimitEntry>;
  return { limits, note };
}

describe('limit fields', () => {
  it('empty means use the default, 0 means unlimited, a number is the override', () => {
    expect(parseField({ text: '', unit: 'GB' }, 'count')).toEqual({ ok: true, value: null });
    expect(parseField({ text: '  ', unit: 'GB' }, 'bytes')).toEqual({ ok: true, value: null });
    expect(parseField({ text: '0', unit: 'GB' }, 'bytes')).toEqual({ ok: true, value: 0 });
    expect(parseField({ text: '25', unit: 'GB' }, 'count')).toEqual({ ok: true, value: 25 });
  });

  it('converts MB and GB to exact bytes', () => {
    expect(parseField({ text: '512', unit: 'MB' }, 'bytes')).toEqual({ ok: true, value: 512 * MB });
    expect(parseField({ text: '1.5', unit: 'GB' }, 'bytes')).toEqual({ ok: true, value: 1.5 * GB });
  });

  it('rejects negatives, text and fractional counts', () => {
    expect(parseField({ text: '-1', unit: 'GB' }, 'count').ok).toBe(false);
    expect(parseField({ text: 'abc', unit: 'GB' }, 'bytes').ok).toBe(false);
    expect(parseField({ text: '1.5', unit: 'GB' }, 'count').ok).toBe(false);
  });

  it('shows a stored value in a sensible unit and round-trips it', () => {
    expect(toFieldState(null, 'bytes')).toEqual({ text: '', unit: 'GB' });
    expect(toFieldState(0, 'bytes')).toEqual({ text: '0', unit: 'GB' });
    expect(toFieldState(5 * GB, 'bytes')).toEqual({ text: '5', unit: 'GB' });
    expect(toFieldState(512 * MB, 'bytes')).toEqual({ text: '512', unit: 'MB' });
    expect(toFieldState(7, 'count')).toEqual({ text: '7', unit: 'GB' });
    for (const bytes of [512 * MB, 5 * GB, 1536 * MB, 3 * MB + 524288]) {
      expect(parseField(toFieldState(bytes, 'bytes'), 'bytes')).toEqual({ ok: true, value: bytes });
    }
  });

  it('retention is in days: 0 keeps forever, empty uses the default', () => {
    expect(parseField({ text: '90', unit: 'GB' }, 'days')).toEqual({ ok: true, value: 90 });
    expect(parseField({ text: '0', unit: 'GB' }, 'days')).toEqual({ ok: true, value: 0 });
    expect(parseField({ text: '', unit: 'GB' }, 'days')).toEqual({ ok: true, value: null });
    expect(parseField({ text: '1.5', unit: 'GB' }, 'days').ok).toBe(false);
    expect(formatLimit(0, 'days')).toBe('Keep forever');
    expect(formatLimit(1, 'days')).toBe('1 day');
    expect(formatLimit(30, 'days')).toBe('30 days');
    const form = formFromDetail(detail({ retentionDays: 14 }));
    const built = buildLimitsBody(form, '');
    if (!('body' in built)) throw new Error('expected a body');
    expect(built.body.retentionDays).toBe(14);
  });

  it('labels 0 as unlimited', () => {
    expect(formatLimit(0, 'bytes')).toBe('Unlimited');
    expect(formatLimit(5 * GB, 'bytes')).toBe('5.00 GB');
    expect(formatLimit(360, 'minutes')).toBe('6 h');
    expect(formatLimit(2000, 'count')).toBe('2,000');
  });
});

describe('limits body', () => {
  it('sends every key: null clears an override, 0 is unlimited, bytes are converted', () => {
    const form = formFromDetail(detail({ storageBytes: 5 * GB, maxProjects: 0 }));
    form.maxSessionBytes = { text: '256', unit: 'MB' };
    const built = buildLimitsBody(form, '  VIP  ');
    if (!('body' in built)) throw new Error('expected a body');
    expect(built.body.storageBytes).toBe(5 * GB);
    expect(built.body.maxProjects).toBe(0);
    expect(built.body.maxSessionsPerDay).toBeNull();
    expect(built.body.maxSessionBytes).toBe(256 * MB);
    expect(built.body.note).toBe('VIP');
    expect(Object.keys(built.body)).toHaveLength(LIMIT_FIELDS.length + 1);
  });

  it('reports the fields it cannot read', () => {
    const form = formFromDetail(detail());
    form.maxProjects = { text: '-3', unit: 'GB' };
    const built = buildLimitsBody(form, '');
    expect('errors' in built && Object.keys(built.errors)).toEqual(['maxProjects']);
  });

  it('knows when the form differs from what is saved', () => {
    const saved = detail({ maxProjects: 3 }, 'note');
    const form = formFromDetail(saved);
    expect(limitsChanged(form, 'note', saved)).toBe(false);
    expect(limitsChanged(form, 'other', saved)).toBe(true);
    expect(limitsChanged({ ...form, maxProjects: { text: '', unit: 'GB' } }, 'note', saved)).toBe(true);
    expect(limitsChanged({ ...form, maxProjects: { text: 'x', unit: 'GB' } }, 'note', saved)).toBe(true);
  });
});

describe('settings body', () => {
  const current: AdminSettings = {
    registrationOpen: false,
    storageBytes: 5 * GB,
    maxProjects: 10,
    maxConcurrentRecordings: 20,
    maxSessionsPerDay: 2000,
    maxRecordedBytesPerDay: 5 * GB,
    maxSessionMinutes: 360,
    maxSessionBytes: 512 * MB,
    maxSceneUploadBytes: 512 * MB,
    maxRevisionsPerScene: 200,
    retentionDays: 90,
    minFreeDiskBytes: 2 * GB,
    updatedAtUtc: null,
    updatedByEmail: null,
  };

  it('sends the password and only what changed', () => {
    const form = settingsForm(current);
    form.maxProjects = { text: '25', unit: 'GB' };
    const built = buildSettingsBody(form, true, current, 'secret');
    expect(built).toEqual({ body: { password: 'secret', maxProjects: 25, registrationOpen: true }, changed: 2 });
  });

  it('has nothing to send when nothing changed, and refuses an empty box', () => {
    const form = settingsForm(current);
    expect(buildSettingsBody(form, false, current, '')).toMatchObject({ changed: 0 });
    form.storageBytes = { text: '', unit: 'GB' };
    expect('errors' in buildSettingsBody(form, false, current, '')).toBe(true);
  });
});

describe('usageFraction', () => {
  it('is null when unlimited and clamped otherwise', () => {
    expect(usageFraction(5, 0)).toBeNull();
    expect(usageFraction(5, 10)).toBe(0.5);
    expect(usageFraction(15, 10)).toBe(1);
  });
});
