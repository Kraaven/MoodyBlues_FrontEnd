import type { ReactNode, SelectHTMLAttributes } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react';
import { formatCount } from '../../lib/format';
import { Button } from '../../ui/Button';
import { cn } from '../../ui/cn';
import type { SortDirection } from '../../api/types';

/** A titled block of the admin pages. */
export function Panel({ title, aside, children, className }: { title?: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cn('rounded-[var(--radius-card)] border border-rule bg-ink-1 p-4 sm:p-5', className)}>
      {(title || aside) && (
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          {title && <h2 className="text-[15px] font-semibold text-fg">{title}</h2>}
          {aside && <div className="text-[13px] text-fg-3">{aside}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/** One figure with its label. */
export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'warn' | 'bad' }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-fg-3">{label}</dt>
      <dd className={cn('tabular mt-0.5 text-[22px] leading-7 text-fg', tone === 'warn' && 'text-caution', tone === 'bad' && 'text-danger-soft')}>{value}</dd>
      {sub && <p className="tabular mt-0.5 text-[12px] text-fg-3">{sub}</p>}
    </div>
  );
}

/** A horizontal bar for a share of something. `fraction` null: no limit, drawn empty. */
export function Meter({ label, fraction, tone }: { label: string; fraction: number | null; tone?: 'accent' | 'warn' | 'bad' }) {
  const level = fraction === null ? 0 : fraction;
  const color = tone === 'bad' || level >= 1 ? 'bg-danger' : tone === 'warn' || level >= 0.85 ? 'bg-caution' : 'bg-accent';
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={fraction === null ? undefined : Math.round(level * 100)}
      className="h-2 w-full overflow-hidden rounded-full bg-ink-4"
    >
      <div className={cn('h-full rounded-full', color)} style={{ width: `${Math.round(level * 100)}%` }} />
    </div>
  );
}

/** A bar split into labelled parts, with a legend. */
export function SplitBar({ label, parts, total }: { label: string; parts: { name: string; value: number; className: string }[]; total: number }) {
  return (
    <div>
      <div role="img" aria-label={label} className="flex h-3 w-full overflow-hidden rounded-full bg-ink-4">
        {parts.map((p) => (
          <div key={p.name} className={p.className} style={{ width: `${total > 0 ? (p.value / total) * 100 : 0}%` }} title={p.name} />
        ))}
      </div>
    </div>
  );
}

export function Select({ label, className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-[13px] text-fg-2">{label}</span>
      <select
        className={cn(
          'h-10 w-full rounded-[var(--radius-control)] border border-rule bg-ink-1 px-3 text-[14px] text-fg outline-none hover:border-rule-strong focus:border-accent/70 focus:shadow-[0_0_0_3px_rgb(245_181_68/0.16)]',
          className,
        )}
        {...props}
      >
        {children}
      </select>
    </label>
  );
}

/** A table that scrolls sideways on a phone instead of squeezing. */
export function TableWrap({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="overflow-x-auto rounded-[var(--radius-card)] border border-rule bg-ink-1" tabIndex={0} role="region" aria-label={label}>
      <table className="w-full min-w-[720px] border-collapse text-left text-[13px]">{children}</table>
    </div>
  );
}

export const th = 'whitespace-nowrap border-b border-rule px-3 py-2.5 text-[12px] font-medium text-fg-3';
export const td = 'border-b border-rule/60 px-3 py-2.5 align-top text-fg-2';

/** A column header that sorts when clicked. */
export function SortHeader<T extends string>({
  id,
  label,
  sort,
  dir,
  onSort,
  align,
}: {
  id: T;
  label: string;
  sort: T;
  dir: SortDirection;
  onSort: (id: T) => void;
  align?: 'right';
}) {
  const active = sort === id;
  return (
    <th scope="col" aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'} className={cn(th, align === 'right' && 'text-right')}>
      <button type="button" onClick={() => onSort(id)} className={cn('inline-flex items-center gap-1 hover:text-fg', active && 'text-fg')}>
        {label}
        {active && (dir === 'asc' ? <ArrowUp className="h-3 w-3" aria-hidden="true" /> : <ArrowDown className="h-3 w-3" aria-hidden="true" />)}
      </button>
    </th>
  );
}

/** Previous and next, with the range on show. */
export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav aria-label="Pages" className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[13px] text-fg-3">
      <span className="tabular">
        {formatCount(from)}-{formatCount(to)} of {formatCount(total)}
      </span>
      <span className="flex items-center gap-2">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <span className="tabular">
          {page} / {pages}
        </span>
        <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">
          <ChevronRight className="h-4 w-4" />
        </Button>
      </span>
    </nav>
  );
}

export function StatusPill({ tone, children }: { tone: 'ok' | 'bad' | 'muted'; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px]',
        tone === 'ok' && 'border-ok/30 bg-ok/10 text-ok',
        tone === 'bad' && 'border-danger/30 bg-danger/10 text-danger-soft',
        tone === 'muted' && 'border-rule bg-ink-3 text-fg-3',
      )}
    >
      {children}
    </span>
  );
}
