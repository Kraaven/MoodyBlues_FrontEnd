import type { SessionMetadata } from '../api/types';

/** A recording from before the Unity client sent metadata, or one that sent none. */
export const NO_METADATA: SessionMetadata = { buildVersion: null, platform: null, unityVersion: null, label: null, tags: [] };

/** "build 1.4.2 · Android · Unity 6000.0.3": what the client said about itself, left out where it said nothing. */
export function metadataLine(meta: SessionMetadata | null | undefined): string {
  if (!meta) return '';
  const parts: string[] = [];
  if (meta.buildVersion) parts.push(`build ${meta.buildVersion}`);
  if (meta.platform) parts.push(meta.platform);
  if (meta.unityVersion) parts.push(`Unity ${meta.unityVersion}`);
  return parts.join(' · ');
}

export function hasMetadata(meta: SessionMetadata | null | undefined): boolean {
  return Boolean(meta && (meta.label || meta.buildVersion || meta.platform || meta.unityVersion || meta.tags.length > 0));
}
