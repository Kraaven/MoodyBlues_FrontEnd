import type { ReactNode } from 'react';
import { useAdminOverview } from '../../api/admin';
import type { AdminOverview, QueueCounts } from '../../api/types';
import { backupHealth } from '../../admin/backup';
import { BarChart, LineChart } from '../../admin/Charts';
import { useWindowTitle } from '../../lib/useWindowTitle';
import { formatAgo, formatBytes, formatCompact, formatCount, formatDateTime, formatDay } from '../../lib/format';
import { ErrorState, Skeleton } from '../../ui/States';
import { Meter, Panel, SplitBar, Stat } from './parts';

function queueTotal(q: QueueCounts): number {
  return q.queued + q.compiling + q.waitingForScene + q.scenesPending + q.scenesProcessing;
}

function StoragePanel({ data }: { data: AdminOverview }) {
  const { storage, disk } = data;
  const usedOfDisk = disk.totalBytes > 0 ? storage.totalBytes / disk.totalBytes : null;
  const lowDisk = disk.freeBytes < disk.minFreeBytes * 2;
  const parts = [
    { name: 'Scenes', value: storage.sceneBytes, className: 'bg-accent', dot: 'bg-accent' },
    { name: 'Raw logs', value: storage.rawLogBytes, className: 'bg-work', dot: 'bg-work' },
    { name: 'Replays', value: storage.replayBytes, className: 'bg-wait', dot: 'bg-wait' },
  ];
  return (
    <Panel title="Storage" aside={`Disk ${formatBytes(disk.totalBytes)}`}>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
        <Stat label="Used by accounts" value={formatBytes(storage.totalBytes)} sub={usedOfDisk === null ? undefined : `${Math.round(usedOfDisk * 100)}% of the disk`} />
        <Stat label="Disk free" value={formatBytes(disk.freeBytes)} tone={lowDisk ? 'warn' : undefined} sub={`Reserve ${formatBytes(disk.minFreeBytes)}`} />
        <Stat label="Disk size" value={formatBytes(disk.totalBytes)} />
        <Stat label="Everything else" value={formatBytes(Math.max(0, disk.totalBytes - disk.freeBytes - storage.totalBytes))} sub="System, database, backups" />
      </dl>
      <div className="mt-5 space-y-2">
        <Meter label="Share of the disk used by stored data" fraction={usedOfDisk} />
        <SplitBar label="Storage by kind" parts={parts} total={storage.totalBytes} />
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-fg-2">
          {parts.map((p) => (
            <li key={p.name} className="flex items-center gap-1.5">
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${p.dot}`} />
              {p.name} <span className="tabular text-fg">{formatBytes(p.value)}</span>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}

function BackupPanel({ lastBackupUtc }: { lastBackupUtc: string | null }) {
  const health = backupHealth(lastBackupUtc);
  return (
    <Panel title="Backup" aside={health.stale ? 'Overdue' : 'On schedule'}>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
        <Stat
          label="Last backup"
          value={lastBackupUtc ? formatAgo(lastBackupUtc) : 'None'}
          sub={lastBackupUtc ? formatDateTime(lastBackupUtc) : health.text}
          tone={health.stale ? 'warn' : undefined}
        />
      </dl>
      {health.stale && (
        <p role="alert" className="mt-4 rounded-[var(--radius-control)] border border-caution/40 bg-caution/10 px-3.5 py-2.5 text-[13px] text-caution">
          {lastBackupUtc ? 'The last backup is more than 26 hours old. The nightly backup may have failed.' : 'No backup has been recorded. Check that the nightly backup is set up.'}
        </p>
      )}
    </Panel>
  );
}

function ChartCard({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  return (
    <Panel title={title} aside={note}>
      {children}
    </Panel>
  );
}

export function OverviewPage() {
  useWindowTitle('Admin');
  const overview = useAdminOverview();
  if (overview.isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-44" />
        <Skeleton className="h-32" />
      </div>
    );
  }
  if (overview.isError) return <ErrorState error={overview.error} title="The overview did not load" onRetry={() => void overview.refetch()} />;

  const data = overview.data;
  const { accounts, queue } = data;
  const labels = data.daily.map((d) => formatDay(d.day));
  const storageDays = data.daily.map((d) => d.storageBytes);
  const missing = storageDays.filter((v) => v === null).length;

  return (
    <div className="space-y-5">
      <StoragePanel data={data} />

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Accounts">
          <dl className="grid grid-cols-3 gap-x-4 gap-y-4">
            <Stat label="Total" value={formatCount(accounts.total)} sub={accounts.suspended > 0 ? `${accounts.suspended} suspended` : undefined} />
            <Stat label="New, 7 days" value={formatCount(accounts.new7d)} />
            <Stat label="New, 30 days" value={formatCount(accounts.new30d)} />
            <Stat label="Active, 7 days" value={formatCount(accounts.active7d)} />
            <Stat label="Active, 30 days" value={formatCount(accounts.active30d)} />
          </dl>
        </Panel>
        <Panel title="Content">
          <dl className="grid grid-cols-3 gap-x-4 gap-y-4">
            <Stat label="Projects" value={formatCompact(data.projects)} />
            <Stat label="Scenes" value={formatCompact(data.scenes)} />
            <Stat label="Uploads" value={formatCompact(data.uploads)} />
            <Stat label="Recordings" value={formatCompact(data.sessions)} />
            <Stat label="Recording now" value={formatCount(data.recordingsLive)} />
          </dl>
        </Panel>
      </div>

      <BackupPanel lastBackupUtc={data.lastBackupUtc} />

      <Panel title="Compile queue" aside={queueTotal(queue) === 0 ? 'Idle' : `${formatCount(queueTotal(queue))} waiting or running`}>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4 lg:grid-cols-7">
          <Stat label="Queued" value={queue.queued} />
          <Stat label="Compiling" value={queue.compiling} />
          <Stat label="Waiting for scene" value={queue.waitingForScene} />
          <Stat label="Scenes pending" value={queue.scenesPending} />
          <Stat label="Scenes processing" value={queue.scenesProcessing} />
          <Stat label="Failed recordings" value={queue.failedSessions} tone={queue.failedSessions > 0 ? 'bad' : undefined} />
          <Stat label="Failed scenes" value={queue.scenesFailed} tone={queue.scenesFailed > 0 ? 'bad' : undefined} />
        </dl>
      </Panel>

      <div className="grid gap-5 md:grid-cols-2">
        <ChartCard title="Storage, 30 days" note={missing > 0 ? `${missing} day${missing === 1 ? '' : 's'} without a snapshot` : undefined}>
          <LineChart title="Storage used per day, last 30 days" values={storageDays} labels={labels} format={formatBytes} />
        </ChartCard>
        <ChartCard title="Sign-ups per day">
          <BarChart title="Sign-ups per day, last 30 days" values={data.daily.map((d) => d.signups)} labels={labels} format={formatCount} />
        </ChartCard>
        <ChartCard title="Recordings per day">
          <BarChart title="Recordings per day, last 30 days" values={data.daily.map((d) => d.sessions)} labels={labels} format={formatCount} />
        </ChartCard>
        <ChartCard title="Uploads per day">
          <BarChart title="Scene uploads per day, last 30 days" values={data.daily.map((d) => d.uploads)} labels={labels} format={formatCount} />
        </ChartCard>
      </div>
    </div>
  );
}
