import type { SceneDetail, SceneVersion } from '../../api/types';

/** The sorts the server offers. */
export const RECORDING_SORTS = ['created', 'duration', 'warnings', 'errors', 'label', 'build'] as const;
export type RecordingSort = (typeof RECORDING_SORTS)[number];
export type SortDir = 'asc' | 'desc';

/** The `v` value that selects the recordings still waiting for an upload of their scene. */
export const WAITING = 'waiting';

export const PAGE_SIZE = 50;

/** Everything the recordings page filters, sorts and pages by. It lives in the URL, so a view can be linked and survives a reload. */
export interface RecordingsFilter {
  /** The scene shown; empty until one is chosen (the page then falls back to the most recently updated). */
  sceneId: string;
  /** A version number of that scene, or `WAITING`; empty for the scene's default version. */
  version: string;
  /** Local calendar days, `YYYY-MM-DD`; empty for no bound. */
  from: string;
  to: string;
  /** Seconds, as typed; empty for no bound. */
  minDuration: string;
  maxDuration: string;
  shared: 'yes' | 'no' | '';
  hasIssues: boolean;
  tag: string;
  sort: RecordingSort;
  dir: SortDir;
  /** Zero based. */
  page: number;
}

export const DEFAULT_FILTER: RecordingsFilter = {
  sceneId: '',
  version: '',
  from: '',
  to: '',
  minDuration: '',
  maxDuration: '',
  shared: '',
  hasIssues: false,
  tag: '',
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
  const version = () => {
    const v = (params.get('v') ?? '').trim();
    return v === WAITING || /^[1-9]\d*$/.test(v) ? v : '';
  };
  const shared = params.get('shared');
  return {
    sceneId: params.get('scene') ?? '',
    version: version(),
    from: day('from'),
    to: day('to'),
    minDuration: seconds('minDuration'),
    maxDuration: seconds('maxDuration'),
    shared: shared === 'yes' || shared === 'no' ? shared : '',
    hasIssues: params.get('issues') === '1',
    tag: (params.get('tag') ?? '').trim().toLowerCase(),
    sort: oneOf(params.get('sort'), RECORDING_SORTS) ?? DEFAULT_FILTER.sort,
    dir: oneOf(params.get('dir'), ['asc', 'desc'] as const) ?? DEFAULT_FILTER.dir,
    page: Number.isInteger(page) && page > 0 ? page : 0,
  };
}

/** The URL query for a filter: only what differs from the default, so the plain page has a plain URL. */
export function filterToParams(filter: RecordingsFilter): URLSearchParams {
  const p = new URLSearchParams();
  if (filter.sceneId) p.set('scene', filter.sceneId);
  if (filter.version) p.set('v', filter.version);
  if (filter.from) p.set('from', filter.from);
  if (filter.to) p.set('to', filter.to);
  if (filter.minDuration) p.set('minDuration', filter.minDuration);
  if (filter.maxDuration) p.set('maxDuration', filter.maxDuration);
  if (filter.shared) p.set('shared', filter.shared);
  if (filter.hasIssues) p.set('issues', '1');
  if (filter.tag) p.set('tag', filter.tag);
  if (filter.sort !== DEFAULT_FILTER.sort) p.set('sort', filter.sort);
  if (filter.dir !== DEFAULT_FILTER.dir) p.set('dir', filter.dir);
  if (filter.page > 0) p.set('page', String(filter.page));
  return p;
}

/** True when anything narrows the list beyond the scene and version (which are always set), sorting and paging do not. */
export function isFiltered(filter: RecordingsFilter): boolean {
  return Boolean(filter.from || filter.to || filter.minDuration || filter.maxDuration || filter.shared || filter.hasIssues || filter.tag);
}

/** The direction a column starts in: text from A, numbers and dates from the largest and newest. */
export function naturalDir(sort: RecordingSort): SortDir {
  return sort === 'label' || sort === 'build' ? 'asc' : 'desc';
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

/** The scene's versions, newest first. */
export function sceneVersions(scene: SceneDetail): SceneVersion[] {
  return [...(scene.current ? [scene.current] : []), ...scene.archived].sort((a, b) => b.version - a.version);
}

/** The version a scene opens on: the current one, else the newest archived, else the recordings waiting for an upload. */
export function defaultVersion(scene: SceneDetail): string {
  const v = scene.current ?? sceneVersions(scene)[0];
  return v ? String(v.version) : WAITING;
}

/** Whether `version` can be shown for this scene: one of its versions, or `waiting` when something waits (or there is nothing else). */
export function isValidVersion(scene: SceneDetail, version: string): boolean {
  if (version === WAITING) return scene.awaitingSceneSessionCount > 0 || sceneVersions(scene).length === 0;
  return sceneVersions(scene).some((v) => String(v.version) === version);
}

/** The scene revision hash of a version number; null for `waiting` or an unknown version. */
export function versionHash(scene: SceneDetail | undefined, version: string): string | null {
  if (!scene || version === WAITING) return null;
  return sceneVersions(scene).find((v) => String(v.version) === version)?.hash ?? null;
}

/** The server's query string for GET /api/projects/{id}/sessions: the scene and either one version's hash or the waiting recordings. */
export function toApiQuery(filter: RecordingsFilter, hash: string | null, pageSize = PAGE_SIZE): string {
  const p = new URLSearchParams();
  p.set('sceneId', filter.sceneId);
  if (filter.version === WAITING) p.set('waiting', 'true');
  else if (hash) p.set('hash', hash);
  if (filter.from) p.set('from', startOfDay(filter.from));
  if (filter.to) p.set('to', endOfDay(filter.to));
  if (filter.minDuration) p.set('minDurationSec', filter.minDuration);
  if (filter.maxDuration) p.set('maxDurationSec', filter.maxDuration);
  if (filter.shared) p.set('shared', filter.shared === 'yes' ? 'true' : 'false');
  if (filter.hasIssues) p.set('hasIssues', 'true');
  if (filter.tag) p.set('tag', filter.tag);
  p.set('sort', filter.sort);
  p.set('dir', filter.dir);
  p.set('page', String(filter.page + 1));
  p.set('pageSize', String(pageSize));
  return `?${p.toString()}`;
}
