import { describe, expect, it } from 'vitest';
import { DEFAULT_FILTER, filterToParams, isFiltered, naturalDir, parseFilter, sortBy, toApiQuery, type RecordingsFilter } from './recordingsFilter';

const full: RecordingsFilter = {
  sceneId: 'a1b2-c3',
  from: '2026-11-01',
  to: '2026-11-30',
  minDuration: '10',
  maxDuration: '600.5',
  status: 'Ready',
  shared: 'yes',
  hasIssues: true,
  tag: 'smoke',
  search: 'android build',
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
    const f = parseFilter(new URLSearchParams('status=Bogus&sort=nope&dir=up&page=-2&from=yesterday&minDuration=abc&shared=maybe'));
    expect(f).toEqual(DEFAULT_FILTER);
  });

  it('lowercases a tag, as the server does', () => {
    expect(parseFilter(new URLSearchParams('tag=Smoke')).tag).toBe('smoke');
  });

  it('says whether anything narrows the list', () => {
    expect(isFiltered(DEFAULT_FILTER)).toBe(false);
    expect(isFiltered({ ...DEFAULT_FILTER, sort: 'errors', dir: 'asc', page: 2 })).toBe(false);
    expect(isFiltered({ ...DEFAULT_FILTER, search: '  ' })).toBe(false);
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
    expect(naturalDir('scene')).toBe('asc');
  });

  it('returns to the first page', () => {
    expect(sortBy({ ...DEFAULT_FILTER, page: 4 }, 'errors').page).toBe(0);
  });
});

describe('toApiQuery', () => {
  it('maps names, one based paging and the three-state flags', () => {
    const q = new URLSearchParams(toApiQuery(full));
    expect(q.get('sceneId')).toBe('a1b2-c3');
    expect(q.get('minDurationSec')).toBe('10');
    expect(q.get('maxDurationSec')).toBe('600.5');
    expect(q.get('status')).toBe('Ready');
    expect(q.get('shared')).toBe('true');
    expect(q.get('hasIssues')).toBe('true');
    expect(q.get('tag')).toBe('smoke');
    expect(q.get('search')).toBe('android build');
    expect(q.get('sort')).toBe('duration');
    expect(q.get('dir')).toBe('asc');
    expect(q.get('page')).toBe('4');
    expect(q.get('pageSize')).toBe('50');
  });

  it('sends the day bounds as instants spanning the whole day', () => {
    const q = new URLSearchParams(toApiQuery({ ...DEFAULT_FILTER, from: '2026-11-01', to: '2026-11-01' }));
    const from = Date.parse(q.get('from')!);
    const to = Date.parse(q.get('to')!);
    expect(to - from).toBeGreaterThanOrEqual(23 * 3_600_000 - 1);
    expect(to - from).toBeLessThanOrEqual(25 * 3_600_000);
  });

  it('sends only sort, dir and paging for the default view, and false for not shared', () => {
    expect([...new URLSearchParams(toApiQuery(DEFAULT_FILTER)).keys()].sort()).toEqual(['dir', 'page', 'pageSize', 'sort']);
    expect(new URLSearchParams(toApiQuery({ ...DEFAULT_FILTER, shared: 'no' })).get('shared')).toBe('false');
  });
});
