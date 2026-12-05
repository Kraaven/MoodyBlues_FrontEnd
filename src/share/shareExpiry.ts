/** How long a new public link lasts. The server accepts these three (`null`: never) and refuses anything else. */
export type ShareExpiryDays = 7 | 30 | null;

export const EXPIRY_CHOICES: readonly { days: ShareExpiryDays; label: string }[] = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: null, label: 'Never' },
];

/** What else a link carries. A flag left out keeps the value the server has. */
export interface ShareFlags {
  includeNotes?: boolean;
  allowEmbed?: boolean;
}

export interface SharingBody extends ShareFlags {
  isPublic: boolean;
  expiresInDays?: ShareExpiryDays;
}

/** The body of PUT /sessions/{id}/sharing. Turning sharing off sends no expiry; turning it on sends the choice (null: never). */
export function sharingBody(isPublic: boolean, expiresInDays: ShareExpiryDays | undefined, flags: ShareFlags = {}): SharingBody {
  const body: SharingBody = isPublic ? { isPublic, expiresInDays: expiresInDays ?? null } : { isPublic };
  if (flags.includeNotes !== undefined) body.includeNotes = flags.includeNotes;
  if (flags.allowEmbed !== undefined) body.allowEmbed = flags.allowEmbed;
  return body;
}

export type ShareState = 'private' | 'active' | 'expiring' | 'expired';

interface Sharing {
  isPublic: boolean;
  shareExpiresAtUtc: string | null;
}

/**
 * What a link is right now. The server keeps `isPublic` true after a link expires (it answers 404 to
 * visitors), so expiry is judged here against the clock. `expiring` is a link with a date still ahead.
 */
export function shareState(sharing: Sharing, now: number = Date.now()): ShareState {
  if (!sharing.isPublic) return 'private';
  if (sharing.shareExpiresAtUtc === null) return 'active';
  return Date.parse(sharing.shareExpiresAtUtc) <= now ? 'expired' : 'expiring';
}

/** True when visitors can open the link. */
export function isLinkLive(sharing: Sharing, now: number = Date.now()): boolean {
  const state = shareState(sharing, now);
  return state === 'active' || state === 'expiring';
}

/** The choice that matches a link's current expiry, for the picker (a date that is neither 7 nor 30 days away reads as the closest). */
export function expiryChoiceFor(sharing: Sharing, now: number = Date.now()): ShareExpiryDays {
  if (sharing.shareExpiresAtUtc === null) return null;
  const days = (Date.parse(sharing.shareExpiresAtUtc) - now) / 86_400_000;
  return days <= 7.5 ? 7 : 30;
}

/** One line about the link's expiry: "Never expires", "Expires Dec 13, 2026", "Expired Dec 1, 2026". Empty for a private link. */
export function expiryText(sharing: Sharing, now: number = Date.now()): string {
  const state = shareState(sharing, now);
  if (state === 'private') return '';
  if (state === 'active') return 'Never expires';
  const date = new Date(sharing.shareExpiresAtUtc as string).toLocaleDateString(undefined, { dateStyle: 'medium' });
  return state === 'expired' ? `Expired ${date}` : `Expires ${date}`;
}
