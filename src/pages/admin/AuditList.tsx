import type { AuditEntry } from '../../api/types';
import { formatDateTime } from '../../lib/format';
import { td, TableWrap, th } from './parts';

/** Audit entries as a table; used by the log and by an account's recent activity. */
export function AuditList({ entries }: { entries: AuditEntry[] }) {
  if (entries.length === 0) return <p className="text-[14px] text-fg-3">Nothing recorded.</p>;
  return (
    <TableWrap label="Audit entries">
      <thead>
        <tr>
          <th className={th}>When</th>
          <th className={th}>Who</th>
          <th className={th}>Action</th>
          <th className={th}>Target</th>
          <th className={th}>Detail</th>
        </tr>
      </thead>
      <tbody>
        {entries.map((e) => (
          <tr key={e.id}>
            <td className={`${td} tabular whitespace-nowrap`}>{formatDateTime(e.atUtc)}</td>
            <td className={`${td} break-all`}>{e.actorEmail ?? 'System'}</td>
            <td className={`${td} whitespace-nowrap font-mono text-[12px] text-fg`}>{e.action}</td>
            <td className={`${td} break-all`}>{e.target ?? ''}</td>
            <td className={`${td} max-w-[320px] break-words`}>{e.detail ?? ''}</td>
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}
