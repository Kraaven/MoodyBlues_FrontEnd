import { describe, expect, it } from 'vitest';
import { DEFER_OTHERS_MS, PrefetchQueue, type PrefetchItem } from './queue';

const item = (projectId: string, sceneId: string, hash = 'h', updatedAt = 0, projectActivity = 0): PrefetchItem => ({
  projectId,
  sceneId,
  url: `/api/projects/${projectId}/scenes/${sceneId}/file?hash=${hash}`,
  sizeBytes: 10,
  updatedAt,
  projectActivity,
});

describe('PrefetchQueue', () => {
  it('serves items in insertion order without focus', () => {
    const q = new PrefetchQueue();
    q.add(item('a', '1'));
    q.add(item('b', '1'));
    expect(q.next(0)?.projectId).toBe('a');
  });

  it('keeps one entry per scene, replaced by a newer revision', () => {
    const q = new PrefetchQueue();
    q.add(item('a', '1', 'old'));
    q.add(item('a', '1', 'new'));
    expect(q.size).toBe(1);
    expect(q.next(0)?.url).toContain('new');
  });

  it('puts the focused project first', () => {
    const q = new PrefetchQueue();
    q.add(item('a', '1'));
    q.add(item('b', '1'));
    q.focus('b');
    expect(q.next(0)?.projectId).toBe('b');
  });

  it('defers other projects until the focused one drained plus the quiet period', () => {
    const q = new PrefetchQueue();
    const mine = item('b', '1');
    q.add(item('a', '1'));
    q.add(mine);
    q.focus('b');
    q.remove(q.next(0)!);
    expect(q.next(1_000)).toBeNull();
    expect(q.retryAfter(1_000)).toBe(DEFER_OTHERS_MS);
    expect(q.next(1_000 + DEFER_OTHERS_MS - 1)).toBeNull();
    expect(q.next(1_000 + DEFER_OTHERS_MS)?.projectId).toBe('a');
  });

  it('restarts the quiet period when a focused scene arrives, and clearing focus releases the rest', () => {
    const q = new PrefetchQueue();
    q.add(item('a', '1'));
    q.focus('b');
    expect(q.next(0)).toBeNull();
    q.add(item('b', '2'));
    expect(q.next(5_000)?.projectId).toBe('b');
    q.focus(null);
    q.remove(item('b', '2'));
    expect(q.next(5_000)?.projectId).toBe('a');
  });

  it('serves the selected scene first, then the focused project\'s others by recency', () => {
    const q = new PrefetchQueue();
    q.add(item('a', 'old', 'h', 1));
    q.add(item('a', 'new', 'h', 3));
    q.add(item('a', 'sel', 'h', 0));
    q.add(item('a', 'mid', 'h', 2));
    q.focus('a', 'sel');
    const order: string[] = [];
    for (let n = q.next(0); n; n = q.next(0)) {
      order.push(n.sceneId);
      q.remove(n);
    }
    expect(order).toEqual(['sel', 'new', 'mid', 'old']);
  });

  it('orders deferred other projects by activity, then scenes by recency', () => {
    const q = new PrefetchQueue();
    q.add(item('b', '1', 'h', 5, 5));
    q.add(item('c', '1', 'h', 1, 9));
    q.add(item('c', '2', 'h', 9, 9));
    q.add(item('b', '2', 'h', 4, 5));
    q.focus('a');
    expect(q.next(0)).toBeNull();
    const t = DEFER_OTHERS_MS;
    const order: string[] = [];
    for (let n = q.next(t); n; n = q.next(t)) {
      order.push(`${n.projectId}${n.sceneId}`);
      q.remove(n);
    }
    expect(order).toEqual(['c2', 'c1', 'b1', 'b2']);
  });

  it('re-prioritises when the selected scene or project changes', () => {
    const q = new PrefetchQueue();
    q.add(item('a', '1', 'h', 2, 2));
    q.add(item('a', '2', 'h', 1, 2));
    q.add(item('b', '1', 'h', 1, 1));
    q.focus('a', '2');
    expect(q.next(0)?.sceneId).toBe('2');
    q.focus('a', '1');
    expect(q.next(0)?.sceneId).toBe('1');
    q.focus('b');
    expect(q.next(0)?.projectId).toBe('b');
  });

  it('a newer revision replaces the older entry and keeps its ordering fields', () => {
    const q = new PrefetchQueue();
    q.add(item('a', '1', 'old', 1));
    q.add(item('a', '2', 'h', 2));
    q.add(item('a', '1', 'new', 3));
    expect(q.size).toBe(2);
    const n = q.next(0)!;
    expect(n.url).toContain('new');
  });
});
