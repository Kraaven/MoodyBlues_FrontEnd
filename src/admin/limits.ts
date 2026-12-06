import type { AdminSettings, AdminSettingsBody, AdminUserDetail, LimitKey, LimitsBody } from '../api/types';
import { formatBytes, formatCount, formatMinutes } from '../lib/format';

/**
 * The limits form, apart from the screen. A limit is a count, a number of bytes or a number of
 * minutes. In the account editor an EMPTY box means "no override: use the default", a 0 means
 * "unlimited" and any other number is the override. Byte limits are typed in MB or GB and kept as exact bytes.
 */

export type LimitKind = 'count' | 'bytes' | 'minutes' | 'days';
export type ByteUnit = 'MB' | 'GB';

export const UNIT_BYTES: Record<ByteUnit, number> = { MB: 1024 ** 2, GB: 1024 ** 3 };

export interface LimitField {
  key: LimitKey;
  label: string;
  kind: LimitKind;
  /** What the limit applies to. */
  scope: string;
}

export const LIMIT_FIELDS: readonly LimitField[] = [
  { key: 'storageBytes', label: 'Storage', kind: 'bytes', scope: 'All projects of the account together' },
  { key: 'maxProjects', label: 'Projects', kind: 'count', scope: 'Per account' },
  { key: 'maxConcurrentRecordings', label: 'Recordings in progress', kind: 'count', scope: 'Per account' },
  { key: 'maxSessionsPerDay', label: 'Recordings per 24 h', kind: 'count', scope: 'Per account' },
  { key: 'maxRecordedBytesPerDay', label: 'Recorded data per 24 h', kind: 'bytes', scope: 'Per account' },
  { key: 'maxSessionMinutes', label: 'Recording length', kind: 'minutes', scope: 'Per recording' },
  { key: 'maxSessionBytes', label: 'Recording size', kind: 'bytes', scope: 'Per recording' },
  { key: 'maxSceneUploadBytes', label: 'Scene upload size', kind: 'bytes', scope: 'Per upload' },
  { key: 'maxRevisionsPerScene', label: 'Versions per scene', kind: 'count', scope: 'Per scene' },
  { key: 'retentionDays', label: 'Keep recordings for', kind: 'days', scope: 'Finished recordings are deleted after this many days unless kept; 0 keeps them forever' },
];

/** What one input holds: the text typed and, for byte limits, its unit. */
export interface FieldState {
  text: string;
  unit: ByteUnit;
}

export type FormState = Record<LimitKey, FieldState>;

/** A value as shown next to a field: "Unlimited" ("Keep forever" for days) for 0, else a readable number. */
export function formatLimit(value: number, kind: LimitKind): string {
  if (value === 0) return kind === 'days' ? 'Keep forever' : 'Unlimited';
  if (kind === 'days') return `${formatCount(value)} ${value === 1 ? 'day' : 'days'}`;
  if (kind === 'bytes') return formatBytes(value);
  if (kind === 'minutes') return formatMinutes(value);
  return formatCount(value);
}

function trimNumber(value: number): string {
  return String(Number(value.toFixed(3)));
}

/** The field for a stored value. null: empty (no override). Bytes use GB when they are a whole number of GB, else MB. */
export function toFieldState(value: number | null, kind: LimitKind): FieldState {
  if (value === null) return { text: '', unit: 'GB' };
  if (kind !== 'bytes' || value === 0) return { text: String(value), unit: 'GB' };
  if (value % UNIT_BYTES.GB === 0) return { text: String(value / UNIT_BYTES.GB), unit: 'GB' };
  return { text: trimNumber(value / UNIT_BYTES.MB), unit: 'MB' };
}

export type ParsedField = { ok: true; value: number | null } | { ok: false; error: string };

/**
 * The value a field means: null (empty, use the default), 0 (unlimited), or a whole number of the limit's
 * own unit (bytes are converted from MB or GB and rounded to a byte).
 */
export function parseField(field: FieldState, kind: LimitKind): ParsedField {
  const text = field.text.trim();
  if (text === '') return { ok: true, value: null };
  if (!/^\d+(\.\d+)?$/.test(text)) return { ok: false, error: 'Enter a number, 0 for unlimited, or leave empty for the default.' };
  const number = Number(text);
  if (!Number.isFinite(number)) return { ok: false, error: 'That number is too large.' };
  if (kind === 'bytes') {
    const bytes = Math.round(number * UNIT_BYTES[field.unit]);
    return Number.isSafeInteger(bytes) ? { ok: true, value: bytes } : { ok: false, error: 'That number is too large.' };
  }
  if (!Number.isInteger(number)) return { ok: false, error: 'Use a whole number.' };
  return { ok: true, value: number };
}

/** The form for an account: each field holds its override, or is empty when it has none. */
export function formFromDetail(detail: Pick<AdminUserDetail, 'limits'>): FormState {
  return Object.fromEntries(LIMIT_FIELDS.map((f) => [f.key, toFieldState(detail.limits[f.key].override, f.kind)])) as FormState;
}

export type LimitErrors = Partial<Record<LimitKey, string>>;

/** The body of PUT /users/{id}/limits (it replaces the whole override set), or the errors per field. */
export function buildLimitsBody(form: FormState, note: string): { body: LimitsBody } | { errors: LimitErrors } {
  const errors: LimitErrors = {};
  const values: Partial<Record<LimitKey, number | null>> = {};
  for (const f of LIMIT_FIELDS) {
    const parsed = parseField(form[f.key], f.kind);
    if (parsed.ok) values[f.key] = parsed.value;
    else errors[f.key] = parsed.error;
  }
  if (Object.keys(errors).length > 0) return { errors };
  const trimmed = note.trim();
  return { body: { ...(values as Record<LimitKey, number | null>), note: trimmed === '' ? null : trimmed } };
}

/** Whether the form differs from what is saved. */
export function limitsChanged(form: FormState, note: string, detail: Pick<AdminUserDetail, 'limits' | 'note'>): boolean {
  const built = buildLimitsBody(form, note);
  if (!('body' in built)) return true;
  if ((detail.note ?? null) !== built.body.note) return true;
  return LIMIT_FIELDS.some((f) => detail.limits[f.key].override !== built.body[f.key]);
}

// ---- Global defaults (the settings page): every box holds a value; 0 is unlimited, empty is not allowed. ---------------------

export type SettingsKey = LimitKey | 'minFreeDiskBytes';

export const SETTINGS_FIELDS: readonly (Omit<LimitField, 'key'> & { key: SettingsKey })[] = [
  ...LIMIT_FIELDS,
  { key: 'minFreeDiskBytes', label: 'Free disk reserve', kind: 'bytes', scope: 'Server-wide; uploads and recordings are refused below it' },
];

export type SettingsForm = Record<SettingsKey, FieldState>;

export function settingsForm(settings: AdminSettings): SettingsForm {
  return Object.fromEntries(SETTINGS_FIELDS.map((f) => [f.key, toFieldState(settings[f.key], f.kind)])) as SettingsForm;
}

/**
 * What to send for the settings: only the fields that changed (the server leaves omitted ones alone), plus the
 * registration switch if it changed. Errors per field when one cannot be read; an empty box is an error here.
 */
export function buildSettingsBody(
  form: SettingsForm,
  registrationOpen: boolean,
  current: AdminSettings,
  password: string,
): { body: AdminSettingsBody; changed: number } | { errors: Partial<Record<SettingsKey, string>> } {
  const errors: Partial<Record<SettingsKey, string>> = {};
  const body: AdminSettingsBody = { password };
  let changed = 0;
  for (const f of SETTINGS_FIELDS) {
    const parsed = parseField(form[f.key], f.kind);
    if (!parsed.ok) errors[f.key] = parsed.error;
    else if (parsed.value === null) errors[f.key] = 'Enter a value. Use 0 for unlimited.';
    else if (parsed.value !== current[f.key]) {
      (body as Record<string, unknown>)[f.key] = parsed.value;
      changed++;
    }
  }
  if (Object.keys(errors).length > 0) return { errors };
  if (registrationOpen !== current.registrationOpen) {
    body.registrationOpen = registrationOpen;
    changed++;
  }
  return { body, changed };
}

/** A usage figure against its effective limit, for the account's bars. `fraction` is null when unlimited. */
export function usageFraction(used: number, limit: number): number | null {
  if (limit <= 0) return null;
  return Math.min(1, Math.max(0, used / limit));
}
