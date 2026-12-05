import { describe, expect, it } from 'vitest';
import { EXPIRY_CHOICES, expiryChoiceFor, expiryText, isLinkLive, shareState, sharingBody } from './shareExpiry';

const NOW = Date.parse('2026-12-06T12:00:00Z');
const day = (n: number) => new Date(NOW + n * 86_400_000).toISOString();

describe('share expiry', () => {
  it('offers 7 days, 30 days and never', () => {
    expect(EXPIRY_CHOICES.map((c) => c.days)).toEqual([7, 30, null]);
  });

  it('sends expiresInDays only when making a link public', () => {
    expect(sharingBody(true, 7)).toEqual({ isPublic: true, expiresInDays: 7 });
    expect(sharingBody(true, null)).toEqual({ isPublic: true, expiresInDays: null });
    expect(sharingBody(true, undefined)).toEqual({ isPublic: true, expiresInDays: null });
    expect(sharingBody(false, 30)).toEqual({ isPublic: false });
  });

  it('carries the notes and embed flags only when they are given', () => {
    expect(sharingBody(true, 30, { includeNotes: true })).toEqual({ isPublic: true, expiresInDays: 30, includeNotes: true });
    expect(sharingBody(true, 7, { allowEmbed: false })).toEqual({ isPublic: true, expiresInDays: 7, allowEmbed: false });
    expect(sharingBody(false, undefined, { includeNotes: false, allowEmbed: true })).toEqual({ isPublic: false, includeNotes: false, allowEmbed: true });
  });

  it('judges a link against the clock, because the server keeps isPublic true after expiry', () => {
    expect(shareState({ isPublic: false, shareExpiresAtUtc: null }, NOW)).toBe('private');
    expect(shareState({ isPublic: true, shareExpiresAtUtc: null }, NOW)).toBe('active');
    expect(shareState({ isPublic: true, shareExpiresAtUtc: day(3) }, NOW)).toBe('expiring');
    expect(shareState({ isPublic: true, shareExpiresAtUtc: day(-1) }, NOW)).toBe('expired');
    expect(shareState({ isPublic: true, shareExpiresAtUtc: new Date(NOW).toISOString() }, NOW)).toBe('expired');
  });

  it('an expired or private link is not live', () => {
    expect(isLinkLive({ isPublic: true, shareExpiresAtUtc: day(-1) }, NOW)).toBe(false);
    expect(isLinkLive({ isPublic: false, shareExpiresAtUtc: null }, NOW)).toBe(false);
    expect(isLinkLive({ isPublic: true, shareExpiresAtUtc: day(2) }, NOW)).toBe(true);
    expect(isLinkLive({ isPublic: true, shareExpiresAtUtc: null }, NOW)).toBe(true);
  });

  it('describes the expiry', () => {
    expect(expiryText({ isPublic: false, shareExpiresAtUtc: null }, NOW)).toBe('');
    expect(expiryText({ isPublic: true, shareExpiresAtUtc: null }, NOW)).toBe('Never expires');
    expect(expiryText({ isPublic: true, shareExpiresAtUtc: day(5) }, NOW)).toMatch(/^Expires /);
    expect(expiryText({ isPublic: true, shareExpiresAtUtc: day(-5) }, NOW)).toMatch(/^Expired /);
  });

  it('shows the picker on the choice that matches the date', () => {
    expect(expiryChoiceFor({ isPublic: true, shareExpiresAtUtc: null }, NOW)).toBeNull();
    expect(expiryChoiceFor({ isPublic: true, shareExpiresAtUtc: day(6.9) }, NOW)).toBe(7);
    expect(expiryChoiceFor({ isPublic: true, shareExpiresAtUtc: day(29) }, NOW)).toBe(30);
  });
});
