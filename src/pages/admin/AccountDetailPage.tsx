import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAdminUser, useDeleteUser, useReinviteUser, useSuspendUser, useUnsuspendUser } from '../../api/admin';
import { canReinvite, reinviteError } from '../../admin/reinvite';
import { errorText } from '../../api/client';
import type { AdminUserDetail } from '../../api/types';
import { formatLimit, usageFraction, type LimitKind } from '../../admin/limits';
import { formatBytes, formatCount, formatDateTime, formatUsage } from '../../lib/format';
import { useWindowTitle } from '../../lib/useWindowTitle';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { FormError } from '../../ui/Field';
import { ErrorState, Skeleton } from '../../ui/States';
import { useToast } from '../../ui/Toast';
import { auditLink } from '../../admin/audit';
import { AuditList } from './AuditList';
import { LimitsEditor } from './LimitsEditor';
import { Meter, Panel, SplitBar, Stat, StatusPill, TableWrap, td, th } from './parts';
import { PasswordDialog } from './PasswordDialog';

function UsageBars({ detail }: { detail: AdminUserDetail }) {
  const { usage, limits } = detail;
  const rows: { label: string; used: number; kind: LimitKind; limit: number }[] = [
    { label: 'Storage', used: usage.storageBytes, kind: 'bytes', limit: limits.storageBytes.effective },
    { label: 'Projects', used: usage.projects, kind: 'count', limit: limits.maxProjects.effective },
    { label: 'Recordings in progress', used: usage.recordingNow, kind: 'count', limit: limits.maxConcurrentRecordings.effective },
    { label: 'Recordings, last 24 h', used: usage.sessionsLast24h, kind: 'count', limit: limits.maxSessionsPerDay.effective },
    { label: 'Recorded data, last 24 h', used: usage.recordedBytesLast24h, kind: 'bytes', limit: limits.maxRecordedBytesPerDay.effective },
  ];
  const show = (n: number, kind: LimitKind) => (kind === 'bytes' ? formatBytes(n) : formatCount(n));
  return (
    <Panel title="Usage against limits">
      <ul className="space-y-4">
        {rows.map((r) => (
          <li key={r.label} className="space-y-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
              <span className="text-fg">{r.label}</span>
              <span className="tabular text-fg-2">{formatUsage(r.used, r.limit, (n) => show(n, r.kind))}</span>
            </div>
            <Meter label={`${r.label}: ${show(r.used, r.kind)} used, limit ${formatLimit(r.limit, r.kind)}`} fraction={usageFraction(r.used, r.limit)} />
          </li>
        ))}
      </ul>
      <div className="mt-5 space-y-2 border-t border-rule pt-4">
        <p className="text-[12px] text-fg-3">Storage by kind</p>
        <SplitBar
          label="Storage by kind"
          total={usage.storageBytes}
          parts={[
            { name: 'Scenes', value: usage.sceneBytes, className: 'bg-accent' },
            { name: 'Raw logs', value: usage.rawLogBytes, className: 'bg-work' },
            { name: 'Replays', value: usage.replayBytes, className: 'bg-wait' },
          ]}
        />
        <p className="tabular text-[12px] text-fg-2">
          Scenes {formatBytes(usage.sceneBytes)} &middot; Raw logs {formatBytes(usage.rawLogBytes)} &middot; Replays {formatBytes(usage.replayBytes)}
        </p>
      </div>
    </Panel>
  );
}

function SuspendDialog({ detail, open, onOpenChange }: { detail: AdminUserDetail; open: boolean; onOpenChange: (open: boolean) => void }) {
  const suspend = useSuspendUser(detail.user.id);
  const notify = useToast();
  const [reason, setReason] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    suspend.mutate(reason.trim(), {
      onSuccess: () => {
        notify(`${detail.user.email} is suspended.`);
        setReason('');
        onOpenChange(false);
      },
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) suspend.reset();
        onOpenChange(next);
      }}
      title="Suspend this account?"
      description="They are signed out and cannot sign in, their keys stop working and their share links show as unavailable. Nothing is deleted."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="suspend-form" variant="danger" loading={suspend.isPending} disabled={!reason.trim()}>
            Suspend
          </Button>
        </>
      }
    >
      <form id="suspend-form" onSubmit={submit} className="space-y-3">
        <label htmlFor="suspend-reason" className="block text-[14px] text-fg">
          Reason (shown to the person when they try to sign in)
        </label>
        <textarea
          id="suspend-reason"
          rows={3}
          required
          autoFocus
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="w-full rounded-[var(--radius-control)] border border-rule bg-ink-1 px-3 py-2 text-[14px] text-fg outline-none hover:border-rule-strong focus:border-accent/70"
        />
        <FormError>{suspend.isError ? errorText(suspend.error) : null}</FormError>
      </form>
    </Dialog>
  );
}

function AccountActions({ detail }: { detail: AdminUserDetail }) {
  const unsuspend = useUnsuspendUser(detail.user.id);
  const remove = useDeleteUser(detail.user.id);
  const reinvite = useReinviteUser(detail.user.id);
  const notify = useToast();
  const navigate = useNavigate();
  const [suspending, setSuspending] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { user } = detail;
  const isAdmin = user.role === 'Admin';

  return (
    <Panel title="Account">
      {user.suspendedAtUtc ? (
        <div className="space-y-3">
          <p className="text-[14px] text-fg-2">
            Suspended {formatDateTime(user.suspendedAtUtc)}.{user.suspendedReason ? <> Reason: <span className="text-fg">{user.suspendedReason}</span></> : null}
          </p>
          <FormError>{unsuspend.isError ? errorText(unsuspend.error) : null}</FormError>
          <Button variant="secondary" loading={unsuspend.isPending} onClick={() => unsuspend.mutate(undefined, { onSuccess: () => notify(`${user.email} can sign in again.`) })}>
            Unsuspend
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" disabled={isAdmin} onClick={() => setSuspending(true)}>
            Suspend account
          </Button>
          {isAdmin && <span className="text-[13px] text-fg-3">An administrator cannot be suspended.</span>}
        </div>
      )}
      {canReinvite(user) && (
        <div className="mt-5 space-y-3 border-t border-rule pt-4">
          <p className="text-[13px] text-fg-3">This person has not signed in yet. Send the invitation email again.</p>
          <FormError>{reinvite.isError ? reinviteError(reinvite.error) : null}</FormError>
          <Button
            variant="secondary"
            loading={reinvite.isPending}
            onClick={() => {
              reinvite.reset();
              reinvite.mutate(undefined, { onSuccess: () => notify(`Invitation sent again to ${user.email}.`) });
            }}
          >
            Resend invite
          </Button>
        </div>
      )}
      <div className="mt-5 border-t border-rule pt-4">
        <p className="mb-3 text-[13px] text-fg-3">Deleting removes the account with all its projects, scenes, recordings and files. This cannot be undone.</p>
        <Button variant="danger" disabled={isAdmin} onClick={() => setDeleting(true)}>
          Delete account
        </Button>
      </div>

      <SuspendDialog detail={detail} open={suspending} onOpenChange={setSuspending} />
      <PasswordDialog
        open={deleting}
        onOpenChange={setDeleting}
        title="Delete this account?"
        destructive
        confirmLabel="Delete account"
        typeToConfirm={user.email}
        body={
          <>
            <p>
              <span className="text-fg">{user.email}</span> has {formatCount(detail.usage.projects)} projects, {formatCount(detail.usage.sessions)} recordings and {formatBytes(detail.usage.storageBytes)} of data. All of it is
              deleted for good.
            </p>
            <p>Enter your own password to continue.</p>
          </>
        }
        onConfirm={async (password) => {
          const result = await remove.mutateAsync(password);
          notify(`Deleted ${user.email}: ${formatCount(result.sessions)} recordings, ${formatBytes(result.bytes)} freed.`);
          navigate('/admin/accounts', { replace: true });
        }}
      />
    </Panel>
  );
}

function Body({ detail }: { detail: AdminUserDetail }) {
  const { user, usage } = detail;
  return (
    <div className="space-y-5">
      <Panel>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="break-all text-[20px] text-fg">{user.email}</h2>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-fg-3">
              Joined {formatDateTime(user.createdAtUtc)}
              {user.lastLoginAtUtc ? ` · Last sign-in ${formatDateTime(user.lastLoginAtUtc)}` : ' · Never signed in'}
            </p>
          </div>
          <span className="flex gap-1.5">
            {user.role === 'Admin' && <StatusPill tone="muted">Administrator</StatusPill>}
            {user.suspendedAtUtc ? <StatusPill tone="bad">Suspended</StatusPill> : <StatusPill tone="ok">Active</StatusPill>}
          </span>
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          <Stat label="Projects" value={formatCount(usage.projects)} />
          <Stat label="Scenes" value={formatCount(usage.scenes)} />
          <Stat label="Uploads" value={formatCount(usage.uploads)} />
          <Stat label="Recordings" value={formatCount(usage.sessions)} />
        </dl>
      </Panel>

      <div className="grid gap-5 lg:grid-cols-2">
        <UsageBars detail={detail} />
        <AccountActions detail={detail} />
      </div>

      <LimitsEditor key={`${detail.limitsUpdatedAtUtc ?? 'none'}`} detail={detail} />

      <Panel title="Projects">
        {detail.projects.length === 0 ? (
          <p className="text-[14px] text-fg-3">No projects.</p>
        ) : (
          <TableWrap label="Projects of this account">
            <thead>
              <tr>
                <th className={th}>Project</th>
                <th className={`${th} text-right`}>Scenes</th>
                <th className={`${th} text-right`}>Uploads</th>
                <th className={`${th} text-right`}>Recordings</th>
                <th className={`${th} text-right`}>Storage</th>
                <th className={th}>Recording</th>
              </tr>
            </thead>
            <tbody>
              {detail.projects.map((p) => (
                <tr key={p.id}>
                  <td className={td}>
                    <span className="text-fg">{p.name}</span>
                    <span className="block text-[12px] text-fg-3">Created {formatDateTime(p.createdAtUtc)}</span>
                  </td>
                  <td className={`${td} tabular text-right`}>{formatCount(p.scenes)}</td>
                  <td className={`${td} tabular text-right`}>{formatCount(p.uploads)}</td>
                  <td className={`${td} tabular text-right`}>{formatCount(p.sessions)}</td>
                  <td className={`${td} tabular text-right`}>{formatBytes(p.storageBytes)}</td>
                  <td className={td}>{p.recordingPaused ? <StatusPill tone="muted">Paused</StatusPill> : <StatusPill tone="ok">On</StatusPill>}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Panel>

      <Panel title="Recent activity" aside={<Link to={auditLink(user.id)} className="text-accent hover:text-accent-hover">Open in audit log</Link>}>
        <AuditList entries={detail.recentAudit} />
      </Panel>
    </div>
  );
}

export function AccountDetailPage() {
  const { userId } = useParams();
  const detail = useAdminUser(userId);
  useWindowTitle(detail.data?.user.email ?? 'Account');

  return (
    <div className="space-y-4">
      <Link to="/admin/accounts" className="inline-flex items-center gap-1.5 text-[13px] text-fg-2 hover:text-fg">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All accounts
      </Link>
      {detail.isPending ? (
        <Skeleton className="h-64" />
      ) : detail.isError ? (
        <ErrorState error={detail.error} title="This account did not load" onRetry={() => void detail.refetch()} />
      ) : (
        <Body detail={detail.data} />
      )}
    </div>
  );
}
