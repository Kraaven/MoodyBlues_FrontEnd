/** The public URL of a shared session, optionally starting at `seconds` into the replay. */
export function shareUrl(origin: string, token: string, seconds?: number | null): string {
  const url = `${origin}/share/${encodeURIComponent(token)}`;
  return seconds !== undefined && seconds !== null && Number.isFinite(seconds) && seconds > 0 ? `${url}?t=${seconds.toFixed(2)}` : url;
}

/** The owner-only link to a scene version in 3D, which reopens the same version. */
export function viewLink(origin: string, base: string, version: number): string {
  return `${origin}${base}/view?version=${version}`;
}

/** The `?t=` start time of a link: positive seconds, otherwise 0. */
export function parseStartTime(value: string | null): number {
  const t = Number(value);
  return value !== null && Number.isFinite(t) && t > 0 ? t : 0;
}

/** The address of a shared session's embeddable player. */
export function embedUrl(origin: string, token: string): string {
  return `${origin}/embed/${encodeURIComponent(token)}`;
}

/** The `<iframe>` to paste into another page. */
export function embedSnippet(origin: string, token: string): string {
  return `<iframe src="${embedUrl(origin, token)}" width="800" height="450" style="border:0" allow="fullscreen" allowfullscreen loading="lazy" title="MoodyBlues replay"></iframe>`;
}
