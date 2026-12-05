import { useSetRecordingPaused } from '../api/queries';
import { errorText } from '../api/client';
import type { ProjectDetail } from '../api/types';
import { Button } from '../ui/Button';
import { useToast } from '../ui/Toast';
import { formatBytes, formatUsage } from '../lib/format';

/** Recording on/off for the project, and how much of each quota it has used. Quotas are per account (storage shows this project's share of it). A limit of 0 is "no limit". */
export function ProjectUsage({ project }: { project: ProjectDetail }) {
  const setPaused = useSetRecordingPaused(project.id);
  const notify = useToast();
  const { usage, recordingPaused } = project;

  const toggle = () =>
    setPaused.mutate(!recordingPaused, {
      onError: (err) => notify(errorText(err, 'Could not change recording.'), 'error'),
    });

  const rows: [string, string][] = [
    ['Account storage', formatUsage(usage.storageUsedBytes, usage.storageLimitBytes, formatBytes)],
    ['This project', `${formatBytes(usage.projectStorageUsedBytes)}${usage.storageUsedBytes > 0 ? ` · ${Math.round((usage.projectStorageUsedBytes / usage.storageUsedBytes) * 100)}% of the account` : ''}`],
    ['Projects', formatUsage(usage.projects, usage.projectsLimit)],
    ['Sessions, last 24 h', formatUsage(usage.sessionsToday, usage.sessionsPerDayLimit)],
    ['Recorded, last 24 h', formatUsage(usage.recordedBytesToday, usage.recordedBytesPerDayLimit, formatBytes)],
    ['Live sessions', formatUsage(usage.recordingSessions, usage.concurrentSessionsLimit)],
  ];

  return (
    <section aria-label="Recording and usage" className="mt-8 rounded-[var(--radius-card)] border border-rule bg-ink-1 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[15px] text-fg">{recordingPaused ? 'Recording is paused' : 'Recording is on'}</p>
          <p className="mt-0.5 text-[13px] text-fg-3">
            {recordingPaused ? 'New sessions are refused until you resume.' : 'Pause to refuse new sessions from this project.'}
          </p>
        </div>
        <Button variant="secondary" size="sm" loading={setPaused.isPending} onClick={toggle}>
          {recordingPaused ? 'Resume recording' : 'Pause recording'}
        </Button>
      </div>
      <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-3 border-t border-rule pt-4 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-[12px] text-fg-3">{label}</dt>
            <dd className="tabular mt-0.5 text-[14px] text-fg">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
