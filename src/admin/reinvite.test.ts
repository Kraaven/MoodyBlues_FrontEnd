import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/client';
import { canReinvite, reinviteError } from './reinvite';

describe('canReinvite', () => {
  it('is offered for an account that never signed in', () => {
    expect(canReinvite({ role: 'User', lastLoginAtUtc: null })).toBe(true);
  });

  it('is not offered once they have signed in', () => {
    expect(canReinvite({ role: 'User', lastLoginAtUtc: '2026-12-01T10:00:00Z' })).toBe(false);
  });

  it('is never offered for an administrator', () => {
    expect(canReinvite({ role: 'Admin', lastLoginAtUtc: null })).toBe(false);
  });
});

describe('reinviteError', () => {
  it('keeps what the server said', () => {
    expect(reinviteError(new ApiError(429, 'Try again in 10 minutes.'))).toBe('Try again in 10 minutes.');
    expect(reinviteError(new ApiError(409, 'Already accepted.'))).toBe('Already accepted.');
  });

  it('has words of its own for 409 and 429 when the server had none', () => {
    expect(reinviteError(new ApiError(409, ''))).toMatch(/already accepted/);
    expect(reinviteError(new ApiError(429, ''))).toMatch(/Wait/);
  });

  it('copes with anything else', () => {
    expect(reinviteError(new Error('offline'))).toBe('offline');
    expect(reinviteError('x')).toBe('The invitation could not be sent.');
  });
});
