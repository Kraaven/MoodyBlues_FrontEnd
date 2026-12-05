import { ApiError } from '../api/client';

/** An account that was invited but has never signed in, and is not an administrator: the only kind an invitation can be sent to again. */
export function canReinvite(user: { role: 'User' | 'Admin'; lastLoginAtUtc: string | null }): boolean {
  return user.role !== 'Admin' && user.lastLoginAtUtc === null;
}

/** The message for a failed re-invite. The server's own words are kept; 409 and 429 get one when it said nothing. */
export function reinviteError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 409) return err.message || 'This person has already accepted their invitation.';
    if (err.status === 429) return err.message || 'An invitation was sent a moment ago. Wait a while before sending another.';
    return err.message;
  }
  return err instanceof Error ? err.message : 'The invitation could not be sent.';
}
