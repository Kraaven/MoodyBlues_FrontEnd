/**
 * The audit log filters by account ID (a Guid), never by email: `actor` is who did it, `account` is whose
 * data it touched. These helpers keep that in one place for the log and the links into it.
 */

/** The audit log filtered to one account, by its id. */
export function auditLink(accountId: string): string {
  return `/admin/audit?account=${encodeURIComponent(accountId)}`;
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A filter value the server can use: an account id. Anything else (an email typed into an old link) is dropped instead of sent. */
export function accountFilter(value: string | null | undefined): string {
  const v = value?.trim() ?? '';
  return GUID.test(v) ? v : '';
}
