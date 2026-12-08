import { describe, expect, it } from 'vitest';
import type { SceneDetail, SceneVersion } from '../../api/types';
import { DEFAULT_FILTER, defaultVersion, filterToParams, isFiltered, isValidVersion, naturalDir, parseFilter, sortBy, toApiQuery, versionHash, WAITING, type RecordingsFilter } from './recordingsFilter';

const full: RecordingsFilter = {
  sceneId: 'a1b2-c3',
  version: '3',
  from: '2026-11-01',
  to: '2026-11-30',
  minDuration: '10',
  maxDuration: '600.5',
  shared: 'yes',
  hasIssues: true,
  tag: 'smoke',
  sort: 'duration',
  dir: 'asc',
  page: 3,
};

describe('recordings filter and the URL', () => {
  it('round-trips every field', () => {
    expect(parseFilter(filterToParams(full))).toEqual(full);
  });

  it('round-trips through a query string', () => {
    const query = filterToParams(full).toString();
    expect(parseFilter(new URLSearchParams(query))).toEqual(full);
  });

  it('writes nothing for the default view', () => {
    expect(filterToParams(DEFAULT_FILTER).toString()).toBe('');
    expect(parseFilter(new URLSearchParams(''))).toEqual(DEFAULT_FILTER);
  });

  it('ignores values it does not understand', () => {
    const f = parseFilter(new URLSearchParams('status=Bogus&q=x&v=abc&sort=status&dir=up&page=-2&from=yesterday&minDuration=abc&shared=maybe'));
    expect(f).toEqual(DEFAULT_FILTER);
  });

  it('keeps a version number or the waiting marker, and nothing else', () => {
    expect(parseFilter(new URLSearchParams('v=waiting')).version).toBe(WAITING);
    expect(parseFilter(new URLSearchParams('v=12')).version).toBe('12');
    expect(parseFilter(new URLSearchParams('v=0')).version).toBe('');
    expect(parseFilter(new URLSearchParams('v=1.5')).version).toBe('');
  });

  it('lowercases a tag, as the server does', () => {
    expect(parseFilter(new URLSearchParams('tag=Smoke')).tag).toBe('smoke');
  });

  it('says whether anything narrows the list', () => {
    expect(isFiltered(DEFAULT_FILTER)).toBe(false);
    expect(isFiltered({ ...DEFAULT_FILTER, sort: 'errors', dir: 'asc', page: 2 })).toBe(false);
    expect(isFiltered({ ...DEFAULT_FILTER, sceneId: 's', version: '2' })).toBe(false);
    expect(isFiltered({ ...DEFAULT_FILTER, hasIssues: true })).toBe(true);
    expect(isFiltered({ ...DEFAULT_FILTER, tag: 'x' })).toBe(true);
  });
});

describe('sortBy', () => {
  it('flips the direction of the sorted column and starts a new one in its natural direction', () => {
    expect(sortBy(DEFAULT_FILTER, 'created')).toMatchObject({ sort: 'created', dir: 'asc' });
    expect(sortBy(DEFAULT_FILTER, 'duration')).toMatchObject({ sort: 'duration', dir: 'desc' });
    expect(sortBy(DEFAULT_FILTER, 'label')).toMatchObject({ sort: 'label', dir: 'asc' });
  });

  it('has a natural direction for each column', () => {
    expect(naturalDir('created')).toBe('desc');
    expect(naturalDir('build')).toBe('asc');
  });

  it('returns to the first page', () => {
    expect(sortBy({ ...DEFAULT_FILTER, page: 4 }, 'errors').page).toBe(0);
  });
});

describe('toApiQuery', () => {
  it('maps names, one based paging and the three-state flags', () => {
    const q = new URLSearchParams(toApiQuery(full, 'hash-3'));
    expect(q.get('sceneId')).toBe('a1b2-c3');
    expect(q.get('hash')).toBe('hash-3');
    expect(q.has('waiting')).toBe(false);
    expect(q.get('minDurationSec')).toBe('10');
    expect(q.get('maxDurationSec')).toBe('600.5');
    expect(q.get('shared')).toBe('true');
    expect(q.get('hasIssues')).toBe('true');
    expect(q.get('tag')).toBe('smoke');
    expect(q.get('sort')).toBe('duration');
    expect(q.get('dir')).toBe('asc');
    expect(q.get('page')).toBe('4');
    expect(q.get('pageSize')).toBe('50');
  });

  it('sends the day bounds as instants spanning the whole day', () => {
    const q = new URLSearchParams(toApiQuery({ ...DEFAULT_FILTER, from: '2026-11-01', to: '2026-11-01' }, null));
    const from = Date.parse(q.get('from')!);
    const to = Date.parse(q.get('to')!);
    expect(to - from).toBeGreaterThanOrEqual(23 * 3_600_000 - 1);
    expect(to - from).toBeLessThanOrEqual(25 * 3_600_000);
  });

  it('sends only the scene, version, sort, dir and paging for the default view, and false for not shared', () => {
    const base = { ...DEFAULT_FILTER, sceneId: 's' };
    expect([...new URLSearchParams(toApiQuery(base, 'h')).keys()].sort()).toEqual(['dir', 'hash', 'page', 'pageSize', 'sceneId', 'sort']);
    expect(new URLSearchParams(toApiQuery({ ...base, shared: 'no' }, 'h')).get('shared')).toBe('false');
  });

  it('asks for the waiting recordings instead of a hash', () => {
    const q = new URLSearchParams(toApiQuery({ ...DEFAULT_FILTER, sceneId: 's', version: WAITING }, null));
    expect(q.get('waiting')).toBe('true');
    expect(q.has('hash')).toBe(false);
  });
});

const ver = (version: number, isCurrent: boolean): SceneVersion => ({
  version,
  hash: `h${version}`,
  uploadedAtUtc: '',
  isCurrent,
  sizeBytes: 0,
  processingStatus: 'Ready',
  errorMessage: null,
  trackedObjectCount: 0,
  sessionCount: 0,
  sessionBytes: 0,
});
const scene = (current: number | null, archived: number[], waiting = 0): SceneDetail => ({
  projectId: 'p',
  sceneId: 's',
  displayName: null,
  unityName: null,
  createdAtUtc: '',
  updatedAtUtc: '',
  current: current === null ? null : ver(current, true),
  archived: archived.map((v) => ver(v, false)),
  awaitingSceneSessionCount: waiting,
  totalBytes: 0,
});

describe('versions', () => {
  it('defaults to the current version, else the newest archived, else waiting', () => {
    expect(defaultVersion(scene(3, [2, 1]))).toBe('3');
    expect(defaultVersion(scene(null, [1, 2]))).toBe('2');
    expect(defaultVersion(scene(null, []))).toBe(WAITING);
  });

  it('accepts only versions the scene has, and waiting when something waits', () => {
    expect(isValidVersion(scene(3, [2]), '2')).toBe(true);
    expect(isValidVersion(scene(3, [2]), '9')).toBe(false);
    expect(isValidVersion(scene(3, [2]), WAITING)).toBe(false);
    expect(isValidVersion(scene(3, [2], 1), WAITING)).toBe(true);
    expect(isValidVersion(scene(null, []), WAITING)).toBe(true);
  });

  it('resolves a version number to its hash', () => {
    expect(versionHash(scene(3, [2]), '2')).toBe('h2');
    expect(versionHash(scene(3, [2]), WAITING)).toBeNull();
    expect(versionHash(undefined, '2')).toBeNull();
  });
});
