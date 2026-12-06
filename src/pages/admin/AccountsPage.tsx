import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Search, UserPlus } from 'lucide-react';
import { useAdminUsers, useInviteUser } from '../../api/admin';
import { ApiError, errorText } from '../../api/client';
import type { AdminUserSort, AdminUsersQuery, SortDirection } from '../../api/types';
import { formatAgo, formatBytes, formatCount, formatDateTime, formatUsage } from '../../lib/format';
import { useWindowTitle } from '../../lib/useWindowTitle';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Field, FormError, Input } from '../../ui/Field';
import { EmptyState, ErrorState, Skeleton } from '../../ui/States';
import { useToast } from '../../ui/Toast';
import { Pager, SortHeader, StatusPill, TableWrap, td, th } from './parts';

const PAGE_SIZE = 25;

function InviteDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const invite = useInviteUser();
  const notify = useToast();
  const [email, setEmail] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    invite.mutate(email.trim(), {
      onSuccess: (user) => {
        notify(`Invited ${user.email}. They were emailed a code.`);
        setEmail('');
        onOpenChange(false);
      },
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) invite.reset();
        onOpenChange(next);
      }}
      title="Invite an account"
      description="Creates the account and emails the person a code to set a password."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="invite-form" loading={invite.isPending} disabled={!email.trim()}>
            Send invite
          </Button>
        </>
      }
    >
      <form id="invite-form" onSubmit={submit} className="space-y-4">
        <Field label="Email address" type="email" autoComplete="off" required autoFocus placeholder="person@studio.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        <FormError>{invite.isError ? (invite.error instanceof ApiError && invite.error.status === 409 ? 'An account with this email already exists.' : errorText(invite.error)) : null}</FormError>
      </form>
    </Dialog>
  );
}

export function AccountsPage() {
  useWindowTitle('Accounts');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [sort, setSort] = useState<AdminUserSort>('createdAt');
  const [dir, setDir] = useState<SortDirection>('desc');
  const [page, setPage] = useState(1);
  const [inviting, setInviting] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => {
      setDebounced(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [search]);

  const query: AdminUsersQuery = { search: debounced, sort, dir, page, pageSize: PAGE_SIZE };
  const users = useAdminUsers(query);

  const onSort = (id: AdminUserSort) => {
    if (id === sort) setDir(dir === 'asc' ? 'desc' : 'asc');
    else {
      setSort(id);
      setDir(id === 'email' ? 'asc' : 'desc');
    }
    setPage(1);
  };
  const header = { sort, dir, onSort };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="relative w-full max-w-sm">
          <label htmlFor="account-search" className="sr-only">
            Search accounts by email
          </label>
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-3" />
          <Input id="account-search" type="search" className="h-10 pl-9 text-[14px]" placeholder="Search by email" autoComplete="off" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Button onClick={() => setInviting(true)}>
          <UserPlus className="h-4 w-4" />
          Invite account
        </Button>
      </div>

      {users.isPending ? (
        <Skeleton className="h-64" />
      ) : users.isError ? (
        <ErrorState error={users.error} title="The accounts did not load" onRetry={() => void users.refetch()} />
      ) : users.data.items.length === 0 ? (
        <EmptyState title="No accounts found">{debounced ? `Nothing matches "${debounced}".` : 'There are no accounts yet.'}</EmptyState>
      ) : (
        <>
          <TableWrap label="Accounts">
            <thead>
              <tr>
                <SortHeader id="email" label="Email" {...header} />
                <SortHeader id="createdAt" label="Joined" {...header} />
                <SortHeader id="lastLogin" label="Last sign-in" {...header} />
                <SortHeader id="projects" label="Projects" align="right" {...header} />
                <SortHeader id="scenes" label="Scenes" align="right" {...header} />
                <SortHeader id="uploads" label="Uploads" align="right" {...header} />
                <SortHeader id="sessions" label="Recordings" align="right" {...header} />
                <SortHeader id="storage" label="Storage" align="right" {...header} />
                <SortHeader id="sessions24h" label="Recordings 24 h" align="right" {...header} />
                <th scope="col" className={th}>
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {users.data.items.map((u) => (
                <tr key={u.id} className="hover:bg-ink-2/50">
                  <td className={td}>
                    <Link to={`/admin/accounts/${u.id}`} className="text-fg hover:text-accent">
                      {u.email}
                    </Link>
                    {u.role === 'Admin' && <span className="ml-2 text-[11px] text-accent">admin</span>}
                  </td>
                  <td className={td} title={formatDateTime(u.createdAtUtc)}>
                    {formatAgo(u.createdAtUtc)}
                  </td>
                  <td className={td} title={u.lastLoginAtUtc ? formatDateTime(u.lastLoginAtUtc) : undefined}>
                    {u.lastLoginAtUtc ? formatAgo(u.lastLoginAtUtc) : 'Never'}
                  </td>
                  <td className={`${td} tabular text-right`}>{formatCount(u.projects)}</td>
                  <td className={`${td} tabular text-right`}>{formatCount(u.scenes)}</td>
                  <td className={`${td} tabular text-right`}>{formatCount(u.uploads)}</td>
                  <td className={`${td} tabular text-right`}>{formatCount(u.sessions)}</td>
                  <td className={`${td} tabular whitespace-nowrap text-right`}>{formatUsage(u.storageBytes, u.storageLimitBytes, formatBytes)}</td>
                  <td className={`${td} tabular text-right`}>{formatCount(u.sessionsLast24h)}</td>
                  <td className={td}>
                    <span className="flex flex-wrap gap-1">
                      {u.suspendedAtUtc ? <StatusPill tone="bad">Suspended</StatusPill> : <StatusPill tone="ok">Active</StatusPill>}
                      {u.hasLimitOverrides && <StatusPill tone="muted">Custom limits</StatusPill>}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <Pager page={users.data.page} pageSize={users.data.pageSize} total={users.data.total} onPage={setPage} />
        </>
      )}

      <InviteDialog open={inviting} onOpenChange={setInviting} />
    </div>
  );
}
