import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAdminAudit, useAdminUsers } from '../../api/admin';
import type { AdminAuditQuery } from '../../api/types';
import { useWindowTitle } from '../../lib/useWindowTitle';
import { Button } from '../../ui/Button';
import { Input } from '../../ui/Field';
import { EmptyState, ErrorState, Skeleton } from '../../ui/States';
import { AuditList } from './AuditList';
import { accountFilter } from '../../admin/audit';
import { Pager, Select } from './parts';

const PAGE_SIZE = 50;

type Filters = Pick<AdminAuditQuery, 'actor' | 'action' | 'account' | 'from' | 'to'>;
const NONE: Filters = { actor: '', action: '', account: '', from: '', to: '' };

function FilterInput({ label, value, onChange, type = 'text', placeholder }: { label: string; value: string; onChange: (v: string) => void; type?: string; placeholder?: string }) {
  return (
    <label className="block min-w-0 space-y-1.5">
      <span className="block text-[13px] text-fg-2">{label}</span>
      <Input type={type} className="h-10 text-[14px]" placeholder={placeholder} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

const PICKER_SIZE = 100;

/** Picks an account by email and filters by its id. An id from a link that is not among the first accounts is kept as its own choice. */
function AccountSelect({ label, value, onChange }: { label: string; value: string; onChange: (id: string) => void }) {
  const users = useAdminUsers({ search: '', sort: 'email', dir: 'asc', page: 1, pageSize: PICKER_SIZE });
  const items = users.data?.items ?? [];
  const known = items.some((u) => u.id === value);
  return (
    <Select label={label} value={value} onChange={(e) => onChange(e.target.value)} disabled={users.isPending && !value} aria-busy={users.isPending}>
      <option value="">{users.isError ? 'Accounts did not load' : 'Any account'}</option>
      {value && !known && <option value={value}>{users.isPending ? 'Loading…' : `Account ${value.slice(0, 8)}`}</option>}
      {items.map((u) => (
        <option key={u.id} value={u.id}>
          {u.email}
        </option>
      ))}
    </Select>
  );
}

export function AuditPage() {
  useWindowTitle('Audit log');
  const [params] = useSearchParams();
  const [filters, setFilters] = useState<Filters>({ ...NONE, account: accountFilter(params.get('account')) });
  const [applied, setApplied] = useState<Filters>(filters);
  const [page, setPage] = useState(1);

  // Typing filters; the query follows a moment after the last key.
  useEffect(() => {
    const id = setTimeout(() => {
      setApplied(filters);
      setPage(1);
    }, 350);
    return () => clearTimeout(id);
  }, [filters]);

  const audit = useAdminAudit({ ...applied, page, pageSize: PAGE_SIZE });
  const set = (key: keyof Filters) => (value: string) => setFilters((f) => ({ ...f, [key]: value }));
  const anyFilter = Object.values(filters).some(Boolean);

  return (
    <div className="space-y-4">
      <form role="search" aria-label="Filter the audit log" onSubmit={(e) => e.preventDefault()} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <AccountSelect label="Actor" value={filters.actor} onChange={set('actor')} />
        <FilterInput label="Action" value={filters.action} onChange={set('action')} placeholder="e.g. user.suspend" />
        <AccountSelect label="Account" value={filters.account} onChange={set('account')} />
        <FilterInput label="From" type="date" value={filters.from} onChange={set('from')} />
        <FilterInput label="To" type="date" value={filters.to} onChange={set('to')} />
      </form>
      {anyFilter && (
        <Button variant="ghost" size="sm" onClick={() => setFilters(NONE)}>
          Clear filters
        </Button>
      )}

      {audit.isPending ? (
        <Skeleton className="h-64" />
      ) : audit.isError ? (
        <ErrorState error={audit.error} title="The audit log did not load" onRetry={() => void audit.refetch()} />
      ) : audit.data.items.length === 0 ? (
        <EmptyState title="No entries">Nothing matches these filters.</EmptyState>
      ) : (
        <>
          <AuditList entries={audit.data.items} />
          <Pager page={audit.data.page} pageSize={audit.data.pageSize} total={audit.data.total} onPage={setPage} />
        </>
      )}
    </div>
  );
}
