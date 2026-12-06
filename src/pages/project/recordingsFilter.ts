import type { SessionStatus } from '../../api/types';

/** The sorts the server offers. */
export const RECORDING_SORTS = ['created', 'duration', 'status', 'scene', 'warnings', 'errors', 'label', 'build'] as const;
export type RecordingSort = (typeof RECORDING_SORTS)[number];
export type SortDir = 'asc' | 'desc';

export const RECORDING_STATUSES: readonly SessionStatus[] = ['Recording', 'Queued', 'Compiling', 'Ready', 'Failed', 'WaitingForScene'];

export const PAGE_SIZE = 50;

/** Everything the recordings page filters, sorts and pages by. It lives in the URL, so a view can be linked and survives a reload. */
export interface RecordingsFilter {
  sceneId: string;
  /** Local calendar days, `YYYY-MM-DD`; empty for no bound. */
  from: string;
  to: string;
  /** Seconds, as typed; empty for no bound. */
  minDuration: string;
  maxDuration: string;
  status: SessionStatus | '';
  shared: 'yes' | 'no' | '';
  hasIssues: boolean;
  tag: string;
  search: string;
  sort: RecordingSort;
  dir: SortDir;
  /** Zero based. */
  page: number;
}

export const DEFAULT_FILTER: RecordingsFilter = {
  sceneId: '',
  from: '',
  to: '',
  minDuration: '',
  maxDuration: '',
  status: '',
  shared: '',
  hasIssues: false,
  tag: '',
  search: '',
  sort: 'created',
  dir: 'desc',
  page: 0,
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SECONDS = /^\d+(\.\d+)?$/;

function oneOf<T extends string>(value: string | null, allowed: readonly T[]): T | null {
  return allowed.includes(value as T) ? (value as T) : null;
}

/** Reads the filter from a URL query. Anything unrecognised falls back to its default, so a hand-edited URL never breaks the page. */
export function parseFilter(params: URLSearchParams): RecordingsFilter {
  const page = Number(params.get('page'));
  const day = (key: string) => {
    const v = params.get(key) ?? '';
    return DAY.test(v) && !Number.isNaN(Date.parse(v)) ? v : '';
  };
  const seconds = (key: string) => {
    const v = (params.get(key) ?? '').trim();
    return SECONDS.test(v) ? v : '';
  };
  const shared = params.get('shared');
  return {
    sceneId: params.get('scene') ?? '',
    from: day('from'),
    to: day('to'),
    minDuration: seconds('minDuration'),
    maxDuration: seconds('maxDuration'),
    status: oneOf(params.get('status'), RECORDING_STATUSES) ?? '',
    shared: shared === 'yes' || shared === 'no' ? shared : '',
    hasIssues: params.get('issues') === '1',
    tag: (params.get('tag') ?? '').trim().toLowerCase(),
    search: params.get('q') ?? '',
    sort: oneOf(params.get('sort'), RECORDING_SORTS) ?? DEFAULT_FILTER.sort,
    dir: oneOf(params.get('dir'), ['asc', 'desc'] as const) ?? DEFAULT_FILTER.dir,
    page: Number.isInteger(page) && page > 0 ? page : 0,
  };
}

/** The URL query for a filter: only what differs from the default, so the plain page has a plain URL. */
export function filterToParams(filter: RecordingsFilter): URLSearchParams {
  const p = new URLSearchParams();
  if (filter.sceneId) p.set('scene', filter.sceneId);
  if (filter.from) p.set('from', filter.from);
  if (filter.to) p.set('to', filter.to);
  if (filter.minDuration) p.set('minDuration', filter.minDuration);
  if (filter.maxDuration) p.set('maxDuration', filter.maxDuration);
  if (filter.status) p.set('status', filter.status);
  if (filter.shared) p.set('shared', filter.shared);
  if (filter.hasIssues) p.set('issues', '1');
  if (filter.tag) p.set('tag', filter.tag);
  if (filter.search.trim()) p.set('q', filter.search.trim());
  if (filter.sort !== DEFAULT_FILTER.sort) p.set('sort', filter.sort);
  if (filter.dir !== DEFAULT_FILTER.dir) p.set('dir', filter.dir);
  if (filter.page > 0) p.set('page', String(filter.page));
  return p;
}

/** True when anything narrows the list (sorting and paging do not). */
export function isFiltered(filter: RecordingsFilter): boolean {
  return (
    Boolean(filter.sceneId || filter.from || filter.to || filter.minDuration || filter.maxDuration || filter.status || filter.shared || filter.hasIssues || filter.tag) ||
    filter.search.trim() !== ''
  );
}

/** The direction a column starts in: text from A, numbers and dates from the largest and newest. */
export function naturalDir(sort: RecordingSort): SortDir {
  return sort === 'scene' || sort === 'label' || sort === 'build' || sort === 'status' ? 'asc' : 'desc';
}

/** Clicking a column: the first click sorts by it in its natural direction, the next flips the direction. */
export function sortBy(filter: RecordingsFilter, sort: RecordingSort): RecordingsFilter {
  if (filter.sort === sort) return { ...filter, dir: filter.dir === 'asc' ? 'desc' : 'asc', page: 0 };
  return { ...filter, sort, dir: naturalDir(sort), page: 0 };
}

/** Local midnight at the start of `day`, as an instant. */
function startOfDay(day: string): string {
  return new Date(`${day}T00:00:00`).toISOString();
}

/** The last instant of a local calendar day (the server's upper bound is inclusive). */
function endOfDay(day: string): string {
  const d = new Date(`${day}T00:00:00`);
  d.setDate(d.getDate() + 1);
  return new Date(d.getTime() - 1).toISOString();
}

/** The server's query string for GET /api/projects/{id}/sessions. */
export function toApiQuery(filter: RecordingsFilter, pageSize = PAGE_SIZE): string {
  const p = new URLSearchParams();
  if (filter.sceneId) p.set('sceneId', filter.sceneId);
  if (filter.from) p.set('from', startOfDay(filter.from));
  if (filter.to) p.set('to', endOfDay(filter.to));
  if (filter.minDuration) p.set('minDurationSec', filter.minDuration);
  if (filter.maxDuration) p.set('maxDurationSec', filter.maxDuration);
  if (filter.status) p.set('status', filter.status);
  if (filter.shared) p.set('shared', filter.shared === 'yes' ? 'true' : 'false');
  if (filter.hasIssues) p.set('hasIssues', 'true');
  if (filter.tag) p.set('tag', filter.tag);
  if (filter.search.trim()) p.set('search', filter.search.trim());
  p.set('sort', filter.sort);
  p.set('dir', filter.dir);
  p.set('page', String(filter.page + 1));
  p.set('pageSize', String(pageSize));
  return `?${p.toString()}`;
}
