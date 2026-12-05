import { useNotificationSettings, useSetNotificationSettings } from '../api/queries';
import { errorText } from '../api/client';
import type { NotifyOnReplay } from '../api/types';
import { SegmentTabs } from '../ui/Tabs';
import { Skeleton } from '../ui/States';
import { useToast } from '../ui/Toast';

const CHOICES: { id: NotifyOnReplay; label: string; hint: string }[] = [
  { id: 'off', label: 'Off', hint: 'No emails about this project.' },
  { id: 'failures', label: 'Failures only', hint: 'An email when a replay could not be built.' },
  { id: 'all', label: 'All', hint: 'An email for every finished replay, and every failure.' },
];

/** Emails about this project's replays. Batched: at most one email per project every 10 minutes. */
export function ProjectNotifications({ projectId }: { projectId: string }) {
  const settings = useNotificationSettings(projectId);
  const save = useSetNotificationSettings(projectId);
  const notify = useToast();
  const value = save.variables ?? settings.data?.notifyOnReplay;
  const hint = CHOICES.find((c) => c.id === value)?.hint;

  return (
    <section aria-label="Notifications" className="mt-4 rounded-[var(--radius-card)] border border-rule bg-ink-1 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p id="notify-label" className="text-[15px] text-fg">
            Email about replays
          </p>
          <p className="mt-0.5 text-[13px] text-fg-3">{settings.isError ? errorText(settings.error) : (hint ?? 'Sent to your account address, at most once every 10 minutes per project.')}</p>
        </div>
        {settings.isPending ? (
          <Skeleton className="h-9 w-64" />
        ) : settings.isError ? null : (
          <div aria-labelledby="notify-label" className={save.isPending ? 'pointer-events-none opacity-60' : undefined}>
            <SegmentTabs
              items={CHOICES}
              value={value ?? 'off'}
              onChange={(next) => save.mutate(next, { onError: (err) => notify(errorText(err, 'Could not save the setting.'), 'error') })}
              className="w-fit [&>button]:min-h-9 [&>button]:px-3 [&>button]:text-[13px]"
            />
          </div>
        )}
      </div>
    </section>
  );
}
