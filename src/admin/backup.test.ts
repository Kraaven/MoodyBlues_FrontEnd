import { describe, expect, it } from 'vitest';
import { backupHealth } from './backup';

const NOW = Date.parse('2026-12-06T12:00:00Z');
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();

describe('backupHealth', () => {
  it('is overdue when no backup is known', () => {
    expect(backupHealth(null, NOW).stale).toBe(true);
  });
  it('is fine within 26 hours and overdue after', () => {
    expect(backupHealth(hoursAgo(3), NOW).stale).toBe(false);
    expect(backupHealth(hoursAgo(26), NOW).stale).toBe(false);
    expect(backupHealth(hoursAgo(26.5), NOW).stale).toBe(true);
  });
});
