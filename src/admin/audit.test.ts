import { describe, expect, it } from 'vitest';
import { auditPath } from '../api/admin';
import type { AdminAuditQuery } from '../api/types';
import { accountFilter, auditLink } from './audit';

const ID = '3f2b8c1e-5a47-4d6b-9e0f-1a2b3c4d5e6f';
const query = (over: Partial<AdminAuditQuery>): AdminAuditQuery => ({ actor: '', action: '', account: '', from: '', to: '', page: 1, pageSize: 50, ...over });

describe('audit filters use account ids', () => {
  it('sends the ids in actor and account', () => {
    const path = auditPath(query({ actor: ID, account: ID }));
    expect(path).toBe(`/api/admin/audit?actor=${ID}&account=${ID}&page=1&pageSize=50`);
    expect(path).not.toContain('%40');
  });

  it('the account page links to the log with the id, not the email', () => {
    expect(auditLink(ID)).toBe(`/admin/audit?account=${ID}`);
  });

  it('keeps an id from a link and drops anything else (an email from an old link)', () => {
    expect(accountFilter(ID)).toBe(ID);
    expect(accountFilter(` ${ID.toUpperCase()} `)).toBe(ID.toUpperCase());
    expect(accountFilter('someone@example.com')).toBe('');
    expect(accountFilter(null)).toBe('');
  });
});
