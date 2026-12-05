import { useState } from 'react';
import { useAdminSettings, useSaveAdminSettings } from '../../api/admin';
import type { AdminSettings } from '../../api/types';
import { buildSettingsBody, settingsForm, SETTINGS_FIELDS, type SettingsForm, type SettingsKey } from '../../admin/limits';
import { formatDateTime } from '../../lib/format';
import { useWindowTitle } from '../../lib/useWindowTitle';
import { Button } from '../../ui/Button';
import { Toggle } from '../../ui/Field';
import { ErrorState, Skeleton } from '../../ui/States';
import { useToast } from '../../ui/Toast';
import { LimitRow } from './LimitsEditor';
import { Panel } from './parts';
import { PasswordDialog } from './PasswordDialog';

function SettingsForm({ settings }: { settings: AdminSettings }) {
  const save = useSaveAdminSettings();
  const notify = useToast();
  const [form, setForm] = useState<SettingsForm>(() => settingsForm(settings));
  const [open, setOpen] = useState(settings.registrationOpen);
  const [errors, setErrors] = useState<Partial<Record<SettingsKey, string>>>({});
  const [asking, setAsking] = useState(false);

  const preview = buildSettingsBody(form, open, settings, '');
  const changed = 'changed' in preview ? preview.changed : 1;

  const review = () => {
    if ('errors' in preview) {
      setErrors(preview.errors);
      return;
    }
    setErrors({});
    setAsking(true);
  };

  return (
    <div className="space-y-5">
      <Panel title="Registration">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p id="registration-label" className="text-[14px] text-fg">
              {open ? 'Open: anyone can create an account' : 'Closed: accounts only by invite'}
            </p>
            <p className="mt-0.5 text-[12px] text-fg-3">Invited accounts always work. Existing accounts are not affected.</p>
          </div>
          <Toggle checked={open} onChange={setOpen} label="Registration open" />
        </div>
      </Panel>

      <Panel title="Default limits" aside="Every account uses these unless it has its own">
        <p className="mb-2 text-[13px] text-fg-3">0 means unlimited (for recordings: keep forever). A change applies to every account without an override, at once.</p>
        {SETTINGS_FIELDS.map((f) => (
          <LimitRow key={f.key} field={f} allowEmpty={false} state={form[f.key]} error={errors[f.key]} onChange={(next) => setForm((prev) => ({ ...prev, [f.key]: next }))} />
        ))}
      </Panel>

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={review} disabled={changed === 0}>
          Save settings
        </Button>
        {settings.updatedAtUtc && (
          <span className="text-[13px] text-fg-3">
            Last saved {formatDateTime(settings.updatedAtUtc)}
            {settings.updatedByEmail ? ` by ${settings.updatedByEmail}` : ''}
          </span>
        )}
      </div>

      <PasswordDialog
        open={asking}
        onOpenChange={setAsking}
        title="Save these settings?"
        confirmLabel="Save settings"
        body={<p>This changes limits for every account without its own override. Enter your own password to continue.</p>}
        onConfirm={async (password) => {
          const built = buildSettingsBody(form, open, settings, password);
          if ('errors' in built) throw new Error('Some values are not valid.');
          const next = await save.mutateAsync(built.body);
          setForm(settingsForm(next));
          setOpen(next.registrationOpen);
          notify('Settings saved.');
        }}
      />
    </div>
  );
}

export function SettingsPage() {
  useWindowTitle('Settings');
  const settings = useAdminSettings();
  if (settings.isPending) return <Skeleton className="h-96" />;
  if (settings.isError) return <ErrorState error={settings.error} title="The settings did not load" onRetry={() => void settings.refetch()} />;
  // Remounts with fresh values when the saved settings change.
  return <SettingsForm key={settings.data.updatedAtUtc ?? 'initial'} settings={settings.data} />;
}
