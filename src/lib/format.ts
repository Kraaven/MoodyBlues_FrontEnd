export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exponent;
  return `${exponent === 0 ? value : value.toFixed(value >= 10 ? 1 : 2)} ${units[exponent]}`;
}

/** A length of time in minutes, for limits: "45 min", "6 h", "1 h 30 min", "2 d". */
export function formatMinutes(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} min`;
  const hours = Math.floor(m / 60);
  const rest = m % 60;
  if (hours >= 48 && rest === 0 && hours % 24 === 0) return `${hours / 24} d`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** "Dec 5" for a `yyyy-MM-dd` day, read as that calendar day wherever the viewer is. */
export function formatDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** `used / limit` for a quota, or `used · no limit` when the limit is 0 (unlimited). `format` renders both numbers. */
export function formatUsage(used: number, limit: number, format: (n: number) => string = formatCount): string {
  return limit > 0 ? `${format(used)} / ${format(limit)}` : `${format(used)} · no limit`;
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${formatCount(count)} ${count === 1 ? one : many}`;
}

/** `02:34`, or `1:02:03` past an hour. */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${String(sec).padStart(2, '0')}` : `${mm}:${String(sec).padStart(2, '0')}`;
}

/** Playhead time: `00:42.36`, or with `decimals` 3 `00:42.360`, or 0 `02:34`. */
export function formatPlayhead(seconds: number, decimals: 0 | 2 | 3 = 2): string {
  const t = Math.max(0, seconds);
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const head = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  if (decimals === 0) return head;
  const scale = decimals === 3 ? 1000 : 100;
  const frac = Math.floor((t % 1) * scale);
  return `${head}.${String(frac).padStart(decimals, '0')}`;
}

/** "Today, 10:42", "Yesterday, 16:52", "Tue, 18:30" within a week, else "Nov 06, 14:32". */
export function formatCaptured(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const time = date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  if (days === 0) return `Today, ${time}`;
  if (days === 1) return `Yesterday, ${time}`;
  if (days > 1 && days < 7) return `${date.toLocaleDateString(undefined, { weekday: 'short' })}, ${time}`;
  return `${date.toLocaleDateString(undefined, { month: 'short', day: '2-digit' })}, ${time}`;
}

/** A short, stable handle for a session: the first six characters of its id, `#3f9c2a`. */
export function sessionHandle(id: string): string {
  return `#${id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toLowerCase()}`;
}

/** 186400 → "186.4k". */
export function formatCompact(value: number): string {
  if (value < 1000) return String(value);
  if (value < 1_000_000) return `${(value / 1000).toFixed(value < 10_000 ? 2 : 1).replace(/\.?0+$/, '')}k`;
  return `${(value / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`;
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

/** "3 minutes ago". */
export function formatAgo(iso: string, now = Date.now()): string {
  const seconds = Math.round((now - new Date(iso).getTime()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  if (Math.abs(seconds) < 60) return rtf.format(-seconds, 'second');
  const minutes = Math.round(seconds / 60);
  if (Math.abs(minutes) < 60) return rtf.format(-minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return rtf.format(-hours, 'hour');
  return rtf.format(-Math.round(hours / 24), 'day');
}

/**
 * `https://mbr_Q7xZ2a…@host`: a connection string with most of its key hidden, for display.
 * Anything that is not a connection string is returned unchanged.
 */
export function maskConnection(connectionString: string): string {
  const match = /^(https?:\/\/)(mb[ru]_[^@]{0,6})[^@]*@(.*)$/.exec(connectionString);
  return match ? `${match[1]}${match[2]}…@${match[3]}` : connectionString;
}

/** What a scene is called: the name it was given here, else its Unity name, else its GUID. */
export function sceneTitle(scene: { displayName: string | null; unityName: string | null; sceneId: string }): string {
  return scene.displayName?.trim() || scene.unityName?.trim() || scene.sceneId;
}

export function safeFilename(name: string, extension: string): string {
  const cleaned = name.trim().replace(/[^a-zA-Z0-9 _.-]/g, '-') || 'file';
  return cleaned.toLowerCase().endsWith(extension) ? cleaned : `${cleaned}${extension}`;
}
