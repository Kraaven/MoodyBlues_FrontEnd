/**
 * What the prefetcher still has to download, in order. Pure and clock-injected so the ordering
 * rules are testable.
 *
 * Rules: one entry per scene (a newer revision replaces the older one). Order:
 *  1. the focused project's selected scene;
 *  2. the focused project's other scenes, most recently updated first;
 *  3. other projects (only after the focused ones drained plus a quiet period, so opening a
 *     project is never slowed by speculative downloads for another), most recently active
 *     project first, and within a project the most recently updated scene first.
 * Entries are only ever a scene's current version; archived versions are never queued.
 */

export interface PrefetchItem {
  projectId: string;
  sceneId: string;
  /** The scene file URL, which includes the revision hash. */
  url: string;
  sizeBytes: number;
  /** When the scene was last updated (epoch ms). */
  updatedAt: number;
  /** When the project last had activity (epoch ms): the newest scene update in it. */
  projectActivity: number;
}

export const DEFER_OTHERS_MS = 10_000;

export class PrefetchQueue {
  private items = new Map<string, PrefetchItem>();
  private focused: string | null = null;
  private selectedScene: string | null = null;
  /** When the focused project ran out of scenes; others become eligible DEFER_OTHERS_MS later. */
  private drainedAt: number | null = null;

  get size(): number {
    return this.items.size;
  }

  add(item: PrefetchItem): void {
    const key = `${item.projectId}/${item.sceneId}`;
    // Re-insert so a replaced revision goes to the back like a new entry.
    this.items.delete(key);
    this.items.set(key, item);
    if (item.projectId === this.focused) this.drainedAt = null;
  }

  remove(item: PrefetchItem): void {
    this.items.delete(`${item.projectId}/${item.sceneId}`);
  }

  /** Changing only the selected scene re-prioritises without restarting the quiet period. */
  focus(projectId: string | null, sceneId: string | null = null): void {
    if (projectId !== this.focused) this.drainedAt = null;
    this.focused = projectId;
    this.selectedScene = projectId ? sceneId : null;
  }

  clear(): void {
    this.items.clear();
    this.focused = null;
    this.selectedScene = null;
    this.drainedAt = null;
  }

  /** The next item to download now, or null when nothing is eligible yet. */
  next(now: number): PrefetchItem | null {
    const all = [...this.items.values()];
    if (this.focused) {
      const mine = all.filter((i) => i.projectId === this.focused);
      if (mine.length > 0) {
        return mine.reduce((best, i) => (this.focusedBefore(i, best) ? i : best));
      }
      this.drainedAt ??= now;
      if (now - this.drainedAt < DEFER_OTHERS_MS) return null;
    }
    // Array order is insertion order, and reduce keeps the earlier item on ties.
    return all.reduce<PrefetchItem | null>((best, i) => (best === null || othersBefore(i, best) ? i : best), null);
  }

  private focusedBefore(a: PrefetchItem, b: PrefetchItem): boolean {
    const aSel = a.sceneId === this.selectedScene;
    const bSel = b.sceneId === this.selectedScene;
    if (aSel !== bSel) return aSel;
    return a.updatedAt > b.updatedAt;
  }

  /** Milliseconds until `next` may return something, when items are pending but deferred; else null. */
  retryAfter(now: number): number | null {
    if (this.items.size === 0 || this.drainedAt === null) return null;
    return Math.max(0, this.drainedAt + DEFER_OTHERS_MS - now);
  }
}

function othersBefore(a: PrefetchItem, b: PrefetchItem): boolean {
  if (a.projectActivity !== b.projectActivity) return a.projectActivity > b.projectActivity;
  if (a.projectId !== b.projectId) return false;
  return a.updatedAt > b.updatedAt;
}
