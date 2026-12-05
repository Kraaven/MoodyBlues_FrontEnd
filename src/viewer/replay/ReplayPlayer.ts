import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { lightBakeOf, lightEnabled } from '../core/lightRules';
import type { Look } from '../core/look';
import { DriverSet, NodeDriver } from './nodeDriver';
import { ReplayObjectKind, type Replay, type ReplayObject } from './replayFile';
import { upperBound } from './trackCursor';

/**
 * Plays a compiled session replay on top of the scene GLB it was recorded in.
 *
 * The transform curves come straight from the replay file and are already in glTF space, the
 * same space as the GLB's nodes, so they are applied as-is. Each recorded object with position,
 * rotation or scale tracks gets a {@link NodeDriver}, which evaluates the file's cubic Hermite
 * keys with a {@link TrackCursor} per track and writes the node's `position`, `quaternion` and
 * `scale`. A track that holds one value is skipped once that value is written, and a node whose
 * tracks all hold stops recomputing its matrix until one of them moves again, so a frame costs
 * only what is moving.
 *
 * Things that are not transforms are one time-sorted list of events walked from the last
 * playhead position, so a frame costs only the changes it crosses:
 * - **Visibility.** Show, Hide and deletion. Three.js hides a node's whole subtree when it is
 *   invisible, which is the cascade the protocol requires.
 * - **Spawns.** A spawned object is a clone of its template node, created when the playhead enters
 *   its lifetime and removed when it leaves, so only objects alive at the current time exist.
 *   Removed clones go to a per-template pool.
 * - **Spawned parts** (protocol v3). A clone's descendants are recorded objects of their own
 *   (kind 2): each is the clone's copy of one template node, found by walking the template and
 *   the clone in parallel. Their drivers live and die with the clone. Bones are ordinary parts,
 *   and skinned templates are cloned with SkeletonUtils so each clone deforms with its own bones.
 * - **Reparenting.** An object whose parent changes during the session is moved to the parent it
 *   has at the current time. Tracks hold local transforms, so `add()` (not `attach()`) is correct.
 *
 * Time is absolute: playback and `seek(t)` both end in the same state for the same t. Playing
 * forward walks the lists; going backward, or jumping far, rebuilds the state at t by binary
 * search. A scene node that is neither driven nor reparented stops recomputing its local matrix
 * (`matrixAutoUpdate` off after one `updateMatrix`); world matrices still follow their parents.
 */
export class ReplayPlayer {
  readonly replay: Replay;
  readonly duration: number;
  currentTime = 0;
  playing = true;
  speed = 1;

  private readonly root: THREE.Object3D;
  private readonly sceneNodes = new Map<number, THREE.Object3D>();
  private readonly originalParents = new Map<number, THREE.Object3D>();
  /** Spawned objects by spawn time, so a parent is always created before what is spawned under it. */
  private readonly spawned: ReplayObject[] = [];
  /** Spawned root id -> its parts. */
  private readonly partsByRoot = new Map<number, ReplayObject[]>();
  private readonly liveClones = new Map<number, LiveClone>();
  /** Part id -> its node inside the live clone. */
  private readonly liveParts = new Map<number, THREE.Object3D>();
  /** Part id -> the parent its node has inside its clone, for putting it back. */
  private readonly partHomes = new Map<number, THREE.Object3D>();
  private readonly clonePool = new Map<number, PooledClone[]>();
  /** objectId -> parent changes sorted by time (parent 0 = scene root). */
  private readonly parentChanges = new Map<number, ParentChange[]>();
  /** objectId -> the parent in effect now (absent: the object's own parent), for objects with parent changes. */
  private readonly currentParent = new Map<number, number>();
  /** objectId -> its visibility over time, for objects whose visibility changes. */
  private readonly visibility = new Map<number, VisibilityList>();
  /** Every lifecycle change of the session, sorted by time. */
  private readonly events: EventList;
  /** Events before this index have been applied. */
  private eventCursor = 0;
  private readonly drivers: DriverSet;
  /** The scene's own lights, and the ones a visibility list drives (the scene-lights setting must still hold for them). */
  private readonly lights: THREE.Object3D[] = [];
  private readonly drivenLights = new Map<THREE.Object3D, number>();
  private showSceneLights = true;
  private lightLook: Look = 'studio';
  private appliedTime = 0;
  /** Set when something visible changed during the current {@link apply}. */
  private moved = false;

  constructor(gltfScene: THREE.Object3D, replay: Replay) {
    this.root = gltfScene;
    this.replay = replay;
    this.duration = replay.durationSeconds;
    this.drivers = new DriverSet((node) => {
      if (!this.moved && ReplayPlayer.isEffectivelyVisible(node)) this.moved = true;
    });

    gltfScene.traverse((node) => {
      // A skinned mesh's bounding sphere is computed once, from its pose at that moment; once
      // the bones move the mesh can leave it and be culled while on screen.
      if (isSkinned(node)) node.frustumCulled = false;
      if ((node as THREE.Light).isLight) this.lights.push(node);
      const id = node.userData?.objectId;
      if (typeof id === 'number' && !this.sceneNodes.has(id)) {
        this.sceneNodes.set(id, node);
        if (node.parent) this.originalParents.set(id, node.parent);
      }
    });

    for (const event of replay.events) {
      if (event.type !== 'Reparent') continue;
      const list = this.parentChanges.get(event.objectId) ?? [];
      list.push({ time: event.time, parent: event.a });
      this.parentChanges.set(event.objectId, list);
    }

    for (const obj of replay.objects) {
      if (obj.kind !== ReplayObjectKind.SpawnedPart) continue;
      const rootId = this.spawnRootOf(obj);
      if (rootId === null) continue;
      const list = this.partsByRoot.get(rootId) ?? [];
      list.push(obj);
      this.partsByRoot.set(rootId, list);
    }

    for (const obj of replay.objects) if (obj.kind === ReplayObjectKind.Spawned) this.spawned.push(obj);
    this.spawned.sort((a, b) => a.spawnTime - b.spawnTime);

    for (const [id, list] of this.buildVisibility()) this.visibility.set(id, list);
    this.events = this.buildEvents();

    // Scene nodes with something to drive; the rest never change their own matrix.
    const driven = new Set<THREE.Object3D>();
    for (const obj of replay.objects) {
      if (obj.kind !== ReplayObjectKind.Scene) continue;
      const node = this.sceneNodes.get(obj.objectId);
      if (!node) continue;
      const driver = new NodeDriver(node, obj);
      if (driver.hasTracks) {
        this.drivers.add(driver);
        driven.add(node);
      }
      if (this.visibility.has(obj.objectId) && this.lights.includes(node)) this.drivenLights.set(node, obj.objectId);
    }
    gltfScene.traverse((node) => {
      if (driven.has(node)) return;
      node.updateMatrix();
      node.matrixAutoUpdate = false;
    });

    this.rebuild(0);
  }

  /**
   * Advances playback by a frame's real-time delta. Returns whether anything visible changed this
   * frame: a node moved, appeared, disappeared or was reparented.
   */
  update(deltaSeconds: number): boolean {
    if (this.playing) {
      const next = this.currentTime + Math.min(deltaSeconds, 1) * this.speed;
      if (next >= this.duration) {
        this.currentTime = this.duration;
        this.playing = false;
      } else {
        this.currentTime = next;
      }
    }
    return this.apply(this.currentTime);
  }

  /**
   * Show or hide the scene's own lights. A light the replay switches on and off follows its
   * visibility list as long as the setting allows it.
   */
  setSceneLights(on: boolean, look: Look): void {
    this.showSceneLights = on;
    this.lightLook = look;
    for (const light of this.lights) light.visible = lightEnabled(light, on, look);
    for (const [light, id] of this.drivenLights) this.applyVisibilityAt(id, light, this.appliedTime);
  }

  /** Moves the playhead to a time. Returns whether anything visible changed, like {@link update}. */
  seek(time: number): boolean {
    this.currentTime = Math.min(Math.max(time, 0), this.duration);
    return this.apply(this.currentTime);
  }

  /** Is this node (and every ancestor) visible right now? For picking. */
  static isEffectivelyVisible(node: THREE.Object3D | null): boolean {
    for (let n = node; n; n = n.parent) {
      if (!n.visible) return false;
    }
    return true;
  }

  /** The scene GLB's root node. */
  get sceneRoot(): THREE.Object3D {
    return this.root;
  }

  /** The node currently standing in for an object id: a scene node, a live clone or a clone's part. */
  getObject(objectId: number): THREE.Object3D | undefined {
    return this.liveClones.get(objectId)?.node ?? this.liveParts.get(objectId) ?? this.sceneNodes.get(objectId);
  }

  /** Whether an object exists at time t (scene objects until deleted; spawns within their lifetime). */
  isAlive(obj: ReplayObject, t: number): boolean {
    const born = obj.kind === ReplayObjectKind.Scene ? true : t >= obj.spawnTime;
    return born && (obj.deleteTime < 0 || t < obj.deleteTime);
  }

  /** The recorded object a node belongs to, walking up to the nearest node with an id. */
  objectIdOf(node: THREE.Object3D | null): number | null {
    for (let n = node; n; n = n.parent) {
      if (typeof n.userData?.objectId === 'number') return n.userData.objectId as number;
      if (n === this.root) break;
    }
    return null;
  }

  /** A display name for an object: its node name, or its template's. */
  nameOf(objectId: number): string {
    const node = this.getObject(objectId);
    if (node?.name) return node.name;
    const obj = this.replay.objectsById.get(objectId);
    const template = obj ? this.sceneNodes.get(obj.templateObjectId) : undefined;
    return template?.name || `Object ${objectId}`;
  }

  dispose(): void {
    for (const [id, live] of this.liveClones) this.removeClone(id, live, false);
    this.liveClones.clear();
    this.liveParts.clear();
    this.partHomes.clear();
    this.drivers.clear();
    this.clonePool.clear();
  }

  // ---------------------------------------------------------------------------------------------

  /** Puts the scene at time t. Returns whether anything visible changed. */
  private apply(t: number): boolean {
    if (t === this.appliedTime) return false;
    this.moved = false;
    const events = this.events;
    // Past the last event the list is simply exhausted; a long jump costs less as a rebuild than as a walk.
    const end = t >= this.appliedTime ? upperBound(events.times, t, this.eventCursor, events.times.length) : 0;
    if (t < this.appliedTime || end - this.eventCursor > MAX_WALKED_EVENTS) {
      this.rebuild(t);
    } else {
      this.runEvents(this.eventCursor, end, t);
      this.eventCursor = end;
      this.drivers.step(t);
      this.appliedTime = t;
    }
    return this.moved;
  }

  /** Rebuilds every piece of state for time t from scratch, finding positions by binary search. */
  private rebuild(t: number): void {
    this.moved = true;
    this.eventCursor = upperBound(this.events.times, t, 0, this.events.times.length);

    for (const [id, changes] of this.parentChanges) {
      const parent = parentAt(changes, t);
      if (parent === undefined) this.currentParent.delete(id);
      else this.currentParent.set(id, parent);
    }

    for (const obj of this.spawned) {
      const live = this.liveClones.get(obj.objectId);
      if (live && !isSpawnAlive(obj, t)) this.removeClone(obj.objectId, live, true);
    }
    for (const obj of this.spawned) {
      if (isSpawnAlive(obj, t) && !this.liveClones.has(obj.objectId)) this.spawn(obj, t);
    }

    for (const [id, list] of this.visibility) {
      const node = this.getObject(id);
      if (node) this.setVisible(node, visibleAt(list, t));
    }
    this.settleParents();

    this.drivers.seek(t);
    this.appliedTime = t;
  }

  /** Applies events [from, to) in order. `t` is the time being played to. */
  private runEvents(from: number, to: number, t: number): void {
    const { types, objectIds, args } = this.events;
    let lifetimeChanged = false;
    for (let i = from; i < to; i++) {
      const id = objectIds[i];
      switch (types[i]) {
        case EventType.Hide:
        case EventType.Show: {
          const node = this.getObject(id);
          if (node) this.setVisible(node, types[i] === EventType.Show);
          break;
        }
        case EventType.Spawn: {
          const obj = this.replay.objectsById.get(id);
          if (obj && !this.liveClones.has(id)) this.spawn(obj, t);
          lifetimeChanged = true;
          break;
        }
        case EventType.Despawn: {
          const live = this.liveClones.get(id);
          if (live) this.removeClone(id, live, true);
          lifetimeChanged = true;
          break;
        }
        case EventType.Reparent:
          this.currentParent.set(id, args[i]);
          if (this.attach(id)) this.moved = true;
          break;
      }
    }
    // Objects parented under a clone follow its coming and going.
    if (lifetimeChanged) this.settleParents();
  }

  /** Sets a node's own visibility. A driven light also needs the scene-lights setting to allow it. */
  private setVisible(node: THREE.Object3D, visible: boolean): void {
    if (this.drivenLights.has(node)) visible = visible && this.lightAllowed(node);
    if (node.visible === visible) return;
    node.visible = visible;
    this.moved = true;
  }

  private lightAllowed(light: THREE.Object3D): boolean {
    return this.showSceneLights && !(this.lightLook === 'game' && lightBakeOf(light) === 'baked');
  }

  /** Puts a node's visibility where its list says it is at time t (nothing for an object whose visibility never changes). */
  private applyVisibilityAt(id: number, node: THREE.Object3D, t: number): void {
    const list = this.visibility.get(id);
    if (list) this.setVisible(node, visibleAt(list, t));
  }

  private spawn(obj: ReplayObject, t: number): void {
    const template = this.sceneNodes.get(obj.templateObjectId);
    if (!template) return;

    const pooled = this.clonePool.get(obj.templateObjectId)?.pop() ?? this.cloneTemplate(template);
    pooled.node.userData = { ...pooled.node.userData, objectId: obj.objectId, isHidden: false };
    pooled.node.visible = true;

    const drivers: NodeDriver[] = [];
    const parts: { id: number; node: THREE.Object3D; parent: THREE.Object3D }[] = [];

    for (const part of this.partsByRoot.get(obj.objectId) ?? []) {
      const node = pooled.byTemplateId.get(part.templateObjectId);
      if (!node || !node.parent) continue;
      node.userData = { ...node.userData, objectId: part.objectId };
      this.liveParts.set(part.objectId, node);
      this.partHomes.set(part.objectId, node.parent);
      parts.push({ id: part.objectId, node, parent: node.parent });
    }

    this.resolveParent(this.currentParent.get(obj.objectId) ?? obj.initialParentObjectId).add(pooled.node);
    pooled.node.matrixWorldNeedsUpdate = true;

    const members = [{ obj, node: pooled.node }];
    for (const part of parts) members.push({ obj: this.replay.objectsById.get(part.id)!, node: part.node });
    for (const { obj: member, node } of members) {
      const driver = new NodeDriver(node, member);
      if (driver.hasTracks) {
        this.drivers.add(driver);
        drivers.push(driver);
      }
      this.applyVisibilityAt(member.objectId, node, t);
    }

    this.liveClones.set(obj.objectId, { node: pooled.node, templateId: obj.templateObjectId, pooled, drivers, parts });
    this.moved = true;
  }

  private removeClone(objectId: number, live: LiveClone, pool: boolean): void {
    for (const driver of live.drivers) this.drivers.remove(driver);
    // Put parts that were reparented elsewhere back inside the clone, so the pooled clone is whole.
    for (const part of live.parts) {
      if (part.node.parent !== part.parent) part.parent.add(part.node);
      const { objectId: _id, ...rest } = part.node.userData;
      part.node.userData = rest;
      this.liveParts.delete(part.id);
      this.partHomes.delete(part.id);
    }
    live.node.removeFromParent();
    this.liveClones.delete(objectId);
    this.moved = true;
    if (!pool) return;

    live.pooled.reset();
    const list = this.clonePool.get(live.templateId) ?? [];
    list.push(live.pooled);
    this.clonePool.set(live.templateId, list);
  }

  /**
   * Clones a template, mapping each template node with an object id to its copy. Ids are removed
   * from the copies (parts get theirs while the clone is live), so a click on part of a clone never
   * reports the template.
   */
  private cloneTemplate(template: THREE.Object3D): PooledClone {
    // SkeletonUtils.clone rebinds each cloned SkinnedMesh to the clone's own bones; a plain
    // clone(true) would leave it bound to the template's skeleton, so it would not move. It keeps
    // the hierarchy, so the parallel walk below still pairs nodes. It needs every bone inside the
    // template, which Unity prefabs guarantee in practice.
    const node = skeletonInside(template) ? cloneSkinned(template) : template.clone(true);
    const byTemplateId = new Map<number, THREE.Object3D>();
    const pairs: [THREE.Object3D, THREE.Object3D][] = [];
    const walk = (src: THREE.Object3D, dst: THREE.Object3D) => {
      pairs.push([src, dst]);
      // The template may be static (see the class comment), and a copy inherits that; a clone moves.
      dst.matrixAutoUpdate = true;
      const id = src.userData?.objectId;
      if (typeof id === 'number') byTemplateId.set(id, dst);
      if (dst !== node && dst.userData && 'objectId' in dst.userData) {
        const { objectId: _ignored, ...rest } = dst.userData;
        dst.userData = rest;
      }
      for (let i = 0; i < src.children.length && i < dst.children.length; i++) walk(src.children[i], dst.children[i]);
    };
    walk(template, node);

    // Restores the template's pose and visibility, for reuse from the pool.
    const reset = () => {
      for (const [src, dst] of pairs) {
        if (dst === node) continue;
        dst.position.copy(src.position);
        dst.quaternion.copy(src.quaternion);
        dst.scale.copy(src.scale);
        dst.visible = src.userData?.isHidden !== true;
      }
    };

    return { node, byTemplateId, reset };
  }

  /** Moves every object that has parent changes to the parent it should have now. */
  private settleParents(): void {
    for (const id of this.parentChanges.keys()) this.attach(id);
  }

  /** Puts an object's node under the parent it should have now. Returns whether it moved. */
  private attach(objectId: number): boolean {
    const node = this.getObject(objectId);
    if (!node) return false;

    const parentId = this.currentParent.get(objectId);
    let desired: THREE.Object3D;
    if (parentId !== undefined) {
      desired = this.resolveParent(parentId);
    } else {
      const obj = this.replay.objectsById.get(objectId);
      if (obj?.kind === ReplayObjectKind.SpawnedPart) desired = this.partHomes.get(objectId) ?? node.parent ?? this.root;
      else if (obj?.kind === ReplayObjectKind.Spawned) desired = this.resolveParent(obj.initialParentObjectId);
      else desired = this.originalParents.get(objectId) ?? this.root;
    }

    if (node.parent === desired || desired === node || isDescendant(desired, node)) return false;
    desired.add(node);
    // A frozen node does not mark itself, and its new parent's world matrix may be current.
    node.matrixWorldNeedsUpdate = true;
    return true;
  }

  private resolveParent(parentId: number): THREE.Object3D {
    if (parentId === 0) return this.root;
    return this.getObject(parentId) ?? this.root;
  }

  /** The spawned root a part belongs to, following initial parents up through other parts. */
  private spawnRootOf(part: ReplayObject): number | null {
    let current: ReplayObject | undefined = part;
    for (let guard = 0; current && guard < 4096; guard++) {
      const parent = this.replay.objectsById.get(current.initialParentObjectId);
      if (!parent) return null;
      if (parent.kind === ReplayObjectKind.Spawned) return parent.objectId;
      if (parent.kind !== ReplayObjectKind.SpawnedPart) return null;
      current = parent;
    }
    return null;
  }

  /**
   * Per object whose visibility ever changes, its visibility over the session. Scene objects start
   * as the GLB says (inactive GameObjects are exported with `isHidden`); spawned objects start
   * visible at their spawn, and their parts as their template node is. Hide/Show set the object's
   * own flag. Deletion (including the cascade to descendants, precomputed by the backend) hides
   * the object for good. An object whose visibility never changes is left as it is.
   */
  private buildVisibility(): Map<number, VisibilityList> {
    const changes = new Map<number, { time: number; visible: boolean }[]>();
    const get = (id: number) => {
      let list = changes.get(id);
      if (!list) {
        list = [];
        changes.set(id, list);
      }
      return list;
    };

    for (const obj of this.replay.objects) {
      const list = get(obj.objectId);
      if (obj.kind === ReplayObjectKind.Spawned) {
        list.push({ time: obj.spawnTime, visible: true });
      } else if (obj.kind === ReplayObjectKind.SpawnedPart) {
        const template = this.sceneNodes.get(obj.templateObjectId);
        list.push({ time: obj.spawnTime, visible: template?.userData?.isHidden !== true });
      } else {
        const node = this.sceneNodes.get(obj.objectId);
        list.push({ time: 0, visible: node ? node.userData?.isHidden !== true : true });
      }
    }

    for (const event of this.replay.events) {
      if (event.type === 'Show') get(event.objectId).push({ time: event.time, visible: true });
      else if (event.type === 'Hide') get(event.objectId).push({ time: event.time, visible: false });
    }

    for (const obj of this.replay.objects) {
      if (obj.deleteTime >= 0) get(obj.objectId).push({ time: obj.deleteTime, visible: false });
    }

    const lists = new Map<number, VisibilityList>();
    for (const [id, list] of changes) {
      list.sort((a, b) => a.time - b.time);
      // Equal times keep the last entry; entries that change nothing are dropped.
      const times: number[] = [];
      const visible: boolean[] = [];
      for (const entry of list) {
        if (times.length > 0 && entry.time <= times[times.length - 1]) {
          visible[visible.length - 1] = entry.visible;
        } else {
          times.push(entry.time);
          visible.push(entry.visible);
        }
      }
      if (visible.some((v) => v !== visible[0])) lists.set(id, { times: Float64Array.from(times), visible: Uint8Array.from(visible, (v) => (v ? 1 : 0)) });
    }
    return lists;
  }

  /** One list of everything that changes over the session, sorted by time. */
  private buildEvents(): EventList {
    const entries: { time: number; type: EventType; objectId: number; arg: number }[] = [];

    for (const [id, list] of this.visibility) {
      // The first entry is the starting state (rebuilt from the list, not replayed).
      for (let i = 1; i < list.times.length; i++) {
        if (list.visible[i] !== list.visible[i - 1]) entries.push({ time: list.times[i], type: list.visible[i] ? EventType.Show : EventType.Hide, objectId: id, arg: 0 });
      }
    }
    for (const obj of this.spawned) {
      if (obj.deleteTime >= 0 && obj.deleteTime <= obj.spawnTime) continue; // never alive
      entries.push({ time: obj.spawnTime, type: EventType.Spawn, objectId: obj.objectId, arg: 0 });
      if (obj.deleteTime >= 0) entries.push({ time: obj.deleteTime, type: EventType.Despawn, objectId: obj.objectId, arg: 0 });
    }
    for (const [id, changes] of this.parentChanges) {
      for (const change of changes) entries.push({ time: change.time, type: EventType.Reparent, objectId: id, arg: change.parent });
    }

    // Array.prototype.sort is stable, so events at one time keep the order above.
    entries.sort((a, b) => a.time - b.time);
    return {
      times: Float64Array.from(entries, (e) => e.time),
      types: Uint8Array.from(entries, (e) => e.type),
      objectIds: Int32Array.from(entries, (e) => e.objectId),
      args: Int32Array.from(entries, (e) => e.arg),
    };
  }
}

/** More events than this crossed in one step are cheaper to rebuild than to walk. */
const MAX_WALKED_EVENTS = 256;

const EventType = {
  Hide: 0,
  Show: 1,
  Spawn: 2,
  Despawn: 3,
  Reparent: 4,
} as const;
type EventType = (typeof EventType)[keyof typeof EventType];

/** Structure of arrays, sorted by `times`. For Reparent, `args` is the new parent id. */
interface EventList {
  times: Float64Array;
  types: Uint8Array;
  objectIds: Int32Array;
  args: Int32Array;
}

interface ParentChange {
  time: number;
  parent: number;
}

/** Visibility changes of one object: `visible[i]` holds from `times[i]`; before the first time it is `visible[0]`. */
interface VisibilityList {
  times: Float64Array;
  visible: Uint8Array;
}

interface PooledClone {
  node: THREE.Object3D;
  byTemplateId: Map<number, THREE.Object3D>;
  reset: () => void;
}

interface LiveClone {
  node: THREE.Object3D;
  templateId: number;
  pooled: PooledClone;
  drivers: NodeDriver[];
  parts: { id: number; node: THREE.Object3D; parent: THREE.Object3D }[];
}

function visibleAt(list: VisibilityList, t: number): boolean {
  const i = upperBound(list.times, t, 0, list.times.length) - 1;
  return list.visible[Math.max(i, 0)] === 1;
}

/** The parent a change list puts an object under at time t, or undefined before its first change. */
function parentAt(changes: ParentChange[], t: number): number | undefined {
  let lo = 0;
  let hi = changes.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (changes[mid].time <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 ? changes[lo - 1].parent : undefined;
}

function isSpawnAlive(obj: ReplayObject, t: number): boolean {
  return t >= obj.spawnTime && (obj.deleteTime < 0 || t < obj.deleteTime);
}

function isDescendant(node: THREE.Object3D, ancestor: THREE.Object3D): boolean {
  for (let n: THREE.Object3D | null = node.parent; n; n = n.parent) if (n === ancestor) return true;
  return false;
}

function isSkinned(node: THREE.Object3D): node is THREE.SkinnedMesh {
  return (node as THREE.SkinnedMesh).isSkinnedMesh === true;
}

/** True if the subtree has skinned meshes and all of their bones are inside it. */
function skeletonInside(root: THREE.Object3D): boolean {
  let skinned = false;
  let inside = true;
  root.traverse((node) => {
    if (!isSkinned(node)) return;
    skinned = true;
    for (const bone of node.skeleton.bones) {
      if (bone !== root && !isDescendant(bone, root)) inside = false;
    }
  });
  return skinned && inside;
}
