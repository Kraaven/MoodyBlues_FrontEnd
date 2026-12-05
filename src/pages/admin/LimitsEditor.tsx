import { useId, useState } from 'react';
import { useSetUserLimits } from '../../api/admin';
import { errorText } from '../../api/client';
import type { AdminUserDetail } from '../../api/types';
import {
  buildLimitsBody,
  formatLimit,
  formFromDetail,
  LIMIT_FIELDS,
  limitsChanged,
  type ByteUnit,
  type FieldState,
  type FormState,
  type LimitErrors,
  type LimitField,
} from '../../admin/limits';
import { formatDateTime } from '../../lib/format';
import { Button } from '../../ui/Button';
import { FormError, Input } from '../../ui/Field';
import { useToast } from '../../ui/Toast';
import { Panel } from './parts';

/** One limit: the default beside the account's override, with the two ways to say "no override" and "unlimited". */
export function LimitRow({
  field,
  state,
  defaultValue,
  error,
  onChange,
  allowEmpty = true,
}: {
  field: Pick<LimitField, 'label' | 'kind' | 'scope'>;
  state: FieldState;
  defaultValue?: number;
  error?: string;
  onChange: (next: FieldState) => void;
  /** False for the global defaults, where a box always has a value. */
  allowEmpty?: boolean;
}) {
  const id = useId();
  const bytes = field.kind === 'bytes';
  const unit = field.kind === 'minutes' ? 'min' : field.kind === 'days' ? 'days' : null;
  const zero = field.kind === 'days' ? 'Keep forever' : 'Unlimited';
  return (
    <div className="grid gap-x-4 gap-y-1.5 border-b border-rule/60 py-3 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] sm:items-start">
      <div className="min-w-0">
        <label htmlFor={id} className="block text-[14px] text-fg">
          {field.label}
        </label>
        <p className="text-[12px] text-fg-3">
          {field.scope}
          {defaultValue !== undefined && (
            <>
              {' '}
              &middot; Default <span className="tabular text-fg-2">{formatLimit(defaultValue, field.kind)}</span>
            </>
          )}
        </p>
      </div>
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            id={id}
            inputMode="decimal"
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            placeholder={allowEmpty && defaultValue !== undefined ? `Default (${formatLimit(defaultValue, field.kind)})` : field.kind === 'days' ? '0 = keep forever' : '0 = unlimited'}
            className="h-10 min-w-0 flex-1 basis-32 text-[14px]"
            value={state.text}
            onChange={(e) => onChange({ ...state, text: e.target.value })}
          />
          {bytes && (
            <select
              aria-label={`${field.label} unit`}
              value={state.unit}
              onChange={(e) => onChange({ ...state, unit: e.target.value as ByteUnit })}
              className="h-10 rounded-[var(--radius-control)] border border-rule bg-ink-1 px-2 text-[14px] text-fg outline-none focus:border-accent/70"
            >
              <option value="MB">MB</option>
              <option value="GB">GB</option>
            </select>
          )}
          {unit && <span className="text-[13px] text-fg-3">{unit}</span>}
          {allowEmpty && (
            <Button variant="ghost" size="sm" onClick={() => onChange({ ...state, text: '' })} disabled={state.text === ''} aria-label={`Use the default for ${field.label}`}>
              Use default
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => onChange({ ...state, text: '0' })} disabled={state.text.trim() === '0'} aria-label={`Make ${field.label} ${zero.toLowerCase()}`}>
            {zero}
          </Button>
        </div>
        {error && (
          <p id={`${id}-error`} className="text-[13px] text-danger">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * The account's limits. Empty = no override (the default applies); 0 = unlimited; anything else replaces the
 * default. Saving replaces the whole set of overrides, as the server does.
 */
export function LimitsEditor({ detail }: { detail: AdminUserDetail }) {
  const save = useSetUserLimits(detail.user.id);
  const notify = useToast();
  const [form, setForm] = useState<FormState>(() => formFromDetail(detail));
  const [note, setNote] = useState(detail.note ?? '');
  const [errors, setErrors] = useState<LimitErrors>({});
  const noteId = useId();
  const dirty = limitsChanged(form, note, detail);

  const submit = () => {
    const built = buildLimitsBody(form, note);
    if ('errors' in built) {
      setErrors(built.errors);
      return;
    }
    setErrors({});
    save.mutate(built.body, {
      onSuccess: (next) => {
        setForm(formFromDetail(next));
        setNote(next.note ?? '');
        notify('Limits saved.');
      },
    });
  };

  return (
    <Panel title="Limits" aside={detail.limitsUpdatedAtUtc ? `Changed ${formatDateTime(detail.limitsUpdatedAtUtc)}` : undefined}>
      <p className="mb-2 text-[13px] text-fg-3">
        Leave a box empty to use the default. Enter 0 for unlimited (for recordings: keep forever). Anything else replaces the default for this account only.
      </p>
      <div>
        {LIMIT_FIELDS.map((f) => (
          <LimitRow
            key={f.key}
            field={f}
            state={form[f.key]}
            defaultValue={detail.limits[f.key].default}
            error={errors[f.key]}
            onChange={(next) => setForm((prev) => ({ ...prev, [f.key]: next }))}
          />
        ))}
      </div>
      <div className="mt-3 space-y-1.5">
        <label htmlFor={noteId} className="block text-[14px] text-fg">
          Note
        </label>
        <textarea
          id={noteId}
          rows={2}
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Why this account has its own limits"
          className="w-full rounded-[var(--radius-control)] border border-rule bg-ink-1 px-3 py-2 text-[14px] text-fg outline-none placeholder:text-fg-3 hover:border-rule-strong focus:border-accent/70"
        />
      </div>
      <div className="mt-4 space-y-3">
        <FormError>{save.isError ? errorText(save.error) : null}</FormError>
        <div className="flex flex-wrap gap-2">
          <Button onClick={submit} loading={save.isPending} disabled={!dirty}>
            Save limits
          </Button>
          <Button
            variant="ghost"
            disabled={!dirty || save.isPending}
            onClick={() => {
              setForm(formFromDetail(detail));
              setNote(detail.note ?? '');
              setErrors({});
            }}
          >
            Reset
          </Button>
        </div>
      </div>
    </Panel>
  );
}
