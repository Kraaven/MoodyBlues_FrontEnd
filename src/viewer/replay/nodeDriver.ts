import type * as THREE from 'three';
import type { ReplayObject } from './replayFile';
import { TrackCursor } from './trackCursor';

/**
 * Drives one scene node (or clone node) from its object's transform tracks.
 *
 * A driver is awake while any of its tracks is moving and asleep while every track holds one
 * value. An asleep driver costs nothing per frame: its node has `matrixAutoUpdate` off, its local
 * matrix was composed once after the last write, and it is only looked at again when the playhead
 * leaves the stretch it sleeps in.
 */
export class NodeDriver {
  readonly node: THREE.Object3D;
  private readonly cursors: TrackCursor[] = [];
  /** Whether the node is asleep. Managed by {@link DriverSet}. */
  asleep = false;
  /** Removed from its set; stale queue entries for it are ignored. */
  dead = false;
  /** Bumped each time the driver falls asleep, to tell its current queue entry from older ones. */
  version = 0;
  /** Position in the set's awake list, or -1. */
  awakeIndex = -1;
  /** After {@link evaluate}: every track holds one value. */
  holding = false;
  private stretchStart = -Infinity;
  private stretchEnd = Infinity;

  constructor(node: THREE.Object3D, obj: ReplayObject) {
    this.node = node;
    if (obj.position) this.cursors.push(new TrackCursor(obj.position, node.position));
    if (obj.rotation) this.cursors.push(new TrackCursor(obj.rotation, node.quaternion));
    if (obj.scale) this.cursors.push(new TrackCursor(obj.scale, node.scale));
  }

  /** Whether the object has anything to drive. */
  get hasTracks(): boolean {
    return this.cursors.length > 0;
  }

  /** Whether t is inside the stretch the driver sleeps in, so its node is already right. */
  sleepsAt(t: number): boolean {
    return this.asleep && t >= this.stretchStart && t < this.stretchEnd;
  }

  /** The time the driver must be looked at again, going forward. */
  get wakeTime(): number {
    return this.stretchEnd;
  }

  /**
   * Moves every track to time t and writes the node's transform. `seeking` finds each track's key
   * by binary search instead of stepping. Returns whether anything was written.
   */
  evaluate(t: number, seeking: boolean): boolean {
    let wrote = false;
    let holding = true;
    let start = -Infinity;
    let end = Infinity;
    for (const cursor of this.cursors) {
      if (seeking ? cursor.updateAfterSeek(t) : cursor.update(t)) wrote = true;
      if (cursor.holding) {
        if (cursor.stretchStart > start) start = cursor.stretchStart;
        if (cursor.stretchEnd < end) end = cursor.stretchEnd;
      } else {
        holding = false;
      }
    }
    this.holding = holding;
    this.stretchStart = start;
    this.stretchEnd = end;
    return wrote;
  }
}

/** A min-heap of sleeping drivers by the time they next change. Entries are dropped lazily once stale. */
class WakeQueue {
  private times: number[] = [];
  private drivers: NodeDriver[] = [];
  private versions: number[] = [];

  get size(): number {
    return this.times.length;
  }

  get nextTime(): number {
    return this.times.length > 0 ? this.times[0] : Infinity;
  }

  clear(): void {
    this.times.length = 0;
    this.drivers.length = 0;
    this.versions.length = 0;
  }

  push(time: number, driver: NodeDriver): void {
    let i = this.times.length;
    this.times.push(time);
    this.drivers.push(driver);
    this.versions.push(driver.version);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.times[parent] <= time) break;
      this.move(i, parent);
      i = parent;
    }
  }

  /** Removes and returns the earliest entry's driver if it is still a current sleeper, else null. */
  pop(): NodeDriver | null {
    const driver = this.drivers[0];
    const version = this.versions[0];
    const last = this.times.length - 1;
    this.move(0, last);
    this.times.pop();
    this.drivers.pop();
    this.versions.pop();
    this.siftDown(0);
    return !driver.dead && driver.asleep && driver.version === version ? driver : null;
  }

  private move(from: number, to: number): void {
    // Swaps two slots (a heap needs nothing else).
    const t = this.times[to];
    const d = this.drivers[to];
    const v = this.versions[to];
    this.times[to] = this.times[from];
    this.drivers[to] = this.drivers[from];
    this.versions[to] = this.versions[from];
    this.times[from] = t;
    this.drivers[from] = d;
    this.versions[from] = v;
  }

  private siftDown(start: number): void {
    const n = this.times.length;
    let i = start;
    for (;;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let smallest = i;
      if (l < n && this.times[l] < this.times[smallest]) smallest = l;
      if (r < n && this.times[r] < this.times[smallest]) smallest = r;
      if (smallest === i) return;
      this.move(i, smallest);
      i = smallest;
    }
  }
}

/**
 * Every driver of a player, split into the awake ones (evaluated each frame) and the sleeping ones
 * (woken by a queue when the playhead reaches the end of their stretch, or by a seek that leaves it).
 */
export class DriverSet {
  private readonly all = new Set<NodeDriver>();
  private readonly awake: NodeDriver[] = [];
  private readonly queue = new WakeQueue();
  private readonly onWrite: (node: THREE.Object3D) => void;

  /** @param onWrite Called with each node whose transform was written. */
  constructor(onWrite: (node: THREE.Object3D) => void) {
    this.onWrite = onWrite;
  }

  /** Adds a driver, awake: it is evaluated by the next {@link step} or {@link seek}. */
  add(driver: NodeDriver): void {
    this.all.add(driver);
    this.wake(driver);
  }

  remove(driver: NodeDriver): void {
    driver.dead = true;
    this.all.delete(driver);
    if (driver.awakeIndex >= 0) this.dropAwake(driver);
    driver.node.matrixAutoUpdate = true;
  }

  clear(): void {
    for (const driver of this.all) this.remove(driver);
    this.queue.clear();
  }

  /** Playing forward to time t: looks only at the drivers that are awake or whose stretch ended. */
  step(t: number): void {
    while (this.queue.size > 0 && this.queue.nextTime <= t) {
      const driver = this.queue.pop();
      if (driver) this.wake(driver);
    }
    for (let i = this.awake.length - 1; i >= 0; i--) this.run(this.awake[i], t, false);
  }

  /** After any jump of the playhead: puts every driver at time t, leaving alone those whose stretch contains it. */
  seek(t: number): void {
    for (const driver of this.all) {
      if (driver.sleepsAt(t)) continue;
      this.run(driver, t, true);
    }
    if (this.queue.size > 2 * this.all.size + 64) this.compactQueue();
  }

  private run(driver: NodeDriver, t: number, seeking: boolean): void {
    const wrote = driver.evaluate(t, seeking);
    if (wrote) this.onWrite(driver.node);
    if (!driver.holding) {
      if (driver.asleep) this.wake(driver);
      return;
    }
    // Every track holds: compose the matrix once for the final write and stop recomputing it.
    const node = driver.node;
    if (wrote || !driver.asleep) node.updateMatrix();
    node.matrixAutoUpdate = false;
    if (driver.awakeIndex >= 0) this.dropAwake(driver);
    driver.asleep = true;
    driver.version++;
    if (driver.wakeTime !== Infinity) this.queue.push(driver.wakeTime, driver);
  }

  private wake(driver: NodeDriver): void {
    driver.asleep = false;
    driver.node.matrixAutoUpdate = true;
    if (driver.awakeIndex < 0) {
      driver.awakeIndex = this.awake.length;
      this.awake.push(driver);
    }
  }

  private dropAwake(driver: NodeDriver): void {
    const last = this.awake.pop()!;
    if (last !== driver) {
      this.awake[driver.awakeIndex] = last;
      last.awakeIndex = driver.awakeIndex;
    }
    driver.awakeIndex = -1;
  }

  /** Rebuilds the queue from the drivers that are asleep, dropping stale entries left by seeks. */
  private compactQueue(): void {
    this.queue.clear();
    for (const driver of this.all) if (driver.asleep && driver.wakeTime !== Infinity) this.queue.push(driver.wakeTime, driver);
  }
}
