import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { parseReplay, ReplayObjectKind } from './replayFile';
import { ReplayPlayer } from './ReplayPlayer';
import { buildReplay } from './testReplay';

const SCENE = ReplayObjectKind.Scene;
const SPAWNED = ReplayObjectKind.Spawned;
const PART = ReplayObjectKind.SpawnedPart;

// Event type codes of the file format.
const SPAWN = 1;
const DELETE = 2;
const SHOW = 3;
const HIDE = 4;
const REPARENT = 5;

function node(id: number | null, name: string): THREE.Object3D {
  const n = new THREE.Group();
  n.name = name;
  if (id !== null) n.userData.objectId = id;
  return n;
}

/** root > [mover > child, still (flat track), parked (never recorded), hopper (reparented), lamp (a light)] */
function scene() {
  const root = node(null, 'root');
  const mover = node(1, 'mover');
  const child = node(5, 'child');
  const still = node(2, 'still');
  const parked = node(3, 'parked');
  const hopper = node(4, 'hopper');
  const lamp = new THREE.PointLight();
  lamp.userData.objectId = 6;
  mover.add(child);
  root.add(mover, still, parked, hopper, lamp);
  still.position.set(9, 9, 9);
  return { root, mover, child, still, parked, hopper, lamp };
}

const replay = () =>
  parseReplay(
    buildReplay({
      duration: 10,
      objects: [1, 2, 3, 4, 5, 6].filter((id) => id !== 3).map((id) => ({ id, kind: SCENE })),
      events: [{ time: 5, type: REPARENT, objectId: 4, a: 1 }],
      tracks: [
        { objectId: 1, channel: 0, times: [0, 10], values: [0, 0, 0, 10, 0, 0], outTangents: [1, 0, 0, 0, 0, 0], inTangents: [0, 0, 0, 1, 0, 0] },
        { objectId: 2, channel: 0, times: [0, 10], values: [1, 2, 3, 1, 2, 3] },
      ],
    }),
  );

describe('ReplayPlayer static nodes', () => {
  it('keeps moving nodes updating, freezes the rest, and applies flat tracks once', () => {
    const s = scene();
    const player = new ReplayPlayer(s.root, replay());

    expect(s.mover.matrixAutoUpdate).toBe(true);
    expect(s.hopper.matrixAutoUpdate).toBe(false);
    expect(s.still.matrixAutoUpdate).toBe(false);
    expect(s.parked.matrixAutoUpdate).toBe(false);
    expect(s.child.matrixAutoUpdate).toBe(false);
    // The flat track's value was written to the node and baked into its matrix.
    expect(s.still.position.toArray()).toEqual([1, 2, 3]);
    expect(new THREE.Vector3().setFromMatrixPosition(s.still.matrix).toArray()).toEqual([1, 2, 3]);
    player.dispose();
  });

  it('moves the children of an animated parent while their own matrix is frozen', () => {
    const s = scene();
    s.child.position.set(0, 1, 0);
    const player = new ReplayPlayer(s.root, replay());
    player.playing = false;
    player.seek(10);
    s.root.updateMatrixWorld(true);
    expect(s.mover.position.x).toBeCloseTo(10);
    expect(s.child.getWorldPosition(new THREE.Vector3()).toArray()).toEqual([expect.closeTo(10), expect.closeTo(1), expect.closeTo(0)]);
    player.dispose();
  });

  it('leaves unrecorded visibility alone and lets scene lights be switched', () => {
    const s = scene();
    const player = new ReplayPlayer(s.root, replay());
    player.setSceneLights(false, 'studio');
    expect(s.lamp.visible).toBe(false);
    player.setSceneLights(true, 'studio');
    expect(s.lamp.visible).toBe(true);
    player.dispose();
  });
});

/**
 * A scene with everything the player handles:
 *  1 mover (x 0 to 10 over the session, with child 5), 8 pauser (holds, moves 2-4, holds; rotates too),
 *  7 blinker (hidden at 2, shown at 4), 4 hopper (reparented under the mover at 5),
 *  20 template (with part template 21), 30 spawned from it at 3 and deleted at 6 (part 31),
 *  40 (reparented under the spawned object at 4), 6 a light hidden from 3.
 */
function world() {
  const root = node(null, 'root');
  const nodes = new Map<number, THREE.Object3D>();
  const make = (id: number, name: string, parent: THREE.Object3D = root) => {
    const n = node(id, name);
    parent.add(n);
    nodes.set(id, n);
    return n;
  };
  const mover = make(1, 'mover');
  make(5, 'child', mover);
  make(8, 'pauser');
  make(7, 'blinker');
  make(4, 'hopper');
  const template = make(20, 'template');
  template.position.set(100, 0, 0);
  make(21, 'templatePart', template);
  make(40, 'drifter');
  const lamp = new THREE.PointLight();
  lamp.userData.objectId = 6;
  root.add(lamp);
  nodes.set(6, lamp);

  const data = parseReplay(
    buildReplay({
      duration: 10,
      objects: [
        ...[1, 4, 5, 6, 7, 8, 20, 21, 40].map((id) => ({ id, kind: SCENE })),
        { id: 30, kind: SPAWNED, template: 20, spawn: 3, del: 6 },
        { id: 31, kind: PART, template: 21, parent: 30, spawn: 3, del: 6 },
      ],
      events: [
        { time: 2, type: HIDE, objectId: 7 },
        { time: 4, type: SHOW, objectId: 7 },
        { time: 3, type: SPAWN, objectId: 30, a: 20 },
        { time: 6, type: DELETE, objectId: 30 },
        { time: 5, type: REPARENT, objectId: 4, a: 1 },
        { time: 4, type: REPARENT, objectId: 40, a: 30 },
        { time: 3, type: HIDE, objectId: 6 },
      ],
      tracks: [
        { objectId: 1, channel: 0, times: [0, 10], values: [0, 0, 0, 10, 0, 0], outTangents: [1, 0, 0, 0, 0, 0], inTangents: [0, 0, 0, 1, 0, 0] },
        // Holds on [0,2) and [4,10], moves on [2,4) (a straight line, so the value stays between its ends).
        { objectId: 8, channel: 0, times: [0, 2, 4, 10], values: [1, 1, 1, 1, 1, 1, 8, 2, 3, 8, 2, 3], outTangents: [0, 0, 0, 3.5, 0.5, 1, 0, 0, 0, 0, 0, 0], inTangents: [0, 0, 0, 0, 0, 0, 3.5, 0.5, 1, 0, 0, 0] },
        { objectId: 8, channel: 1, times: [0, 2, 4], values: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0.7071068, 0.7071068], outTangents: [0, 0, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0], inTangents: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0, 0] },
        // The spawned object slides, and its part spins up.
        { objectId: 30, channel: 0, times: [3, 6], values: [0, 0, 0, 6, 0, 0], outTangents: [2, 0, 0, 0, 0, 0], inTangents: [0, 0, 0, 2, 0, 0] },
        { objectId: 31, channel: 1, times: [3, 6], values: [0, 0, 0, 1, 0, 0.7071068, 0, 0.7071068], outTangents: [0.3, 0, 0, 0, 0, 0, 0, 0], inTangents: [0, 0, 0, 0, 0.3, 0, 0, 0] },
      ],
    }),
  );
  const player = new ReplayPlayer(root, data);
  player.playing = false;
  return { root, nodes, player };
}

const IDS = [1, 4, 5, 6, 7, 8, 20, 21, 30, 31, 40];

/** Everything observable about the scene: per object whether it is in the scene, shown, its parent, and its local and world pose. */
function snapshot(root: THREE.Object3D, player: ReplayPlayer) {
  root.updateMatrixWorld(true);
  return IDS.map((id) => {
    const n = player.getObject(id);
    const inScene = !!n && (n.parent !== null || n === root);
    if (!n || !inScene) return { id, inScene: false };
    return {
      id,
      inScene: true,
      shown: ReplayPlayer.isEffectivelyVisible(n),
      parent: n.parent === root ? 0 : player.objectIdOf(n.parent),
      local: [...n.position.toArray(), ...n.quaternion.toArray(), ...n.scale.toArray()],
      world: n.matrixWorld.toArray(),
    };
  });
}

const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 9));

describe('ReplayPlayer time handling', () => {
  it('gives the same scene for the same time whatever the path to it', () => {
    const times = [0, 0.5, 2, 2.5, 3, 3.5, 4, 5, 5.5, 6, 6.5, 9.99, 10];
    for (const t of times) {
      const fresh = world();
      fresh.player.seek(t);
      const expected = snapshot(fresh.root, fresh.player);

      const wandering = world();
      // Forward, far backward, forward again, then to t from both sides and twice.
      for (const via of [9, 1, 7, 3.2, 0, 10, t + 0.3, t - 0.3, t, t]) wandering.player.seek(via);
      expect(snapshot(wandering.root, wandering.player)).toEqual(expected);
    }
  });

  it('plays forward to the same scene as seeking there', () => {
    const played = world();
    played.player.playing = true;
    played.player.speed = 1;
    let checked = 0;
    for (let frame = 0; frame < 700; frame++) {
      played.player.update(1 / 60);
      played.root.updateMatrixWorld(true);
      if (frame % 25 === 0) {
        const seeked = world();
        seeked.player.seek(played.player.currentTime);
        expect(snapshot(played.root, played.player)).toEqual(snapshot(seeked.root, seeked.player));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(20);
    expect(played.player.currentTime).toBe(10);
  });

  it('plays across many events to the same scene as a long seek', () => {
    // 600 show/hide changes: a jump over them is rebuilt rather than walked, and must agree with walking them.
    const build = () => {
      const root = node(null, 'root');
      const blinker = node(7, 'blinker');
      root.add(blinker);
      const events = Array.from({ length: 600 }, (_, i) => ({ time: 0.01 + i * 0.015, type: i % 2 === 0 ? HIDE : SHOW, objectId: 7 }));
      const player = new ReplayPlayer(root, parseReplay(buildReplay({ duration: 10, objects: [{ id: 7, kind: SCENE }], events })));
      player.playing = false;
      return { blinker, player };
    };
    const jumped = build();
    const stepped = build();
    for (const t of [0.5, 3.017, 5, 9.2, 10]) {
      jumped.player.seek(t);
      for (let s = stepped.player.currentTime; s < t; s = Math.min(s + 0.02, t)) stepped.player.seek(Math.min(s + 0.02, t));
      expect(jumped.blinker.visible).toBe(stepped.blinker.visible);
    }
  });

  it('applies every kind of event at exactly its time', () => {
    const { player, nodes, root } = world();
    const at = (t: number) => {
      player.seek(t);
      root.updateMatrixWorld(true);
    };

    // Hide at 2, show at 4.
    at(1.999);
    expect(nodes.get(7)!.visible).toBe(true);
    at(2);
    expect(nodes.get(7)!.visible).toBe(false);
    at(3.999);
    expect(nodes.get(7)!.visible).toBe(false);
    at(4);
    expect(nodes.get(7)!.visible).toBe(true);

    // Spawn at 3, delete at 6.
    at(2.999);
    expect(player.getObject(30)).toBeUndefined();
    expect(player.getObject(31)).toBeUndefined();
    at(3);
    expect(player.getObject(30)?.parent).toBe(root);
    expect(player.getObject(31)?.parent).toBe(player.getObject(30));
    at(5.999);
    expect(player.getObject(30)?.parent).toBe(root);
    at(6);
    expect(player.getObject(30)).toBeUndefined();
    expect(player.getObject(31)).toBeUndefined();

    // Reparent at 5.
    at(4.999);
    expect(nodes.get(4)!.parent).toBe(root);
    at(5);
    expect(nodes.get(4)!.parent).toBe(nodes.get(1));
    at(1);
    expect(nodes.get(4)!.parent).toBe(root);

    // A hidden light, with the setting on.
    at(2.999);
    expect(nodes.get(6)!.visible).toBe(true);
    at(3);
    expect(nodes.get(6)!.visible).toBe(false);
    player.dispose();
  });

  it('follows a clone and its parts, and brings back a pooled clone in its starting pose', () => {
    const { player, root } = world();
    player.seek(4.5);
    const clone = player.getObject(30)!;
    const part = player.getObject(31)!;
    expect(clone.userData.objectId).toBe(30);
    expect(clone.children.includes(part)).toBe(true);
    // The part is the clone's copy of the template's part: the template keeps its own id.
    expect(player.getObject(21)).not.toBe(part);
    expect(player.objectIdOf(part)).toBe(31);
    expect(clone.position.x).toBeCloseTo(3, 9); // halfway through a 6 m slide
    expect(part.quaternion.length()).toBeCloseTo(1, 9);
    expect(part.quaternion.w).not.toBeCloseTo(1, 3);

    player.seek(7);
    expect(clone.parent).toBeNull();
    expect(part.userData.objectId).toBeUndefined();
    player.seek(3);
    root.updateMatrixWorld(true);
    // The same node comes back from the pool at the start of its slide, its part unspun.
    expect(player.getObject(30)).toBe(clone);
    expect(clone.position.x).toBeCloseTo(0, 9);
    near(part.quaternion.toArray(), [0, 0, 0, 1]);
    player.dispose();
  });

  it('keeps an object under a clone while the clone lives, and puts it back after', () => {
    const { player, nodes, root } = world();
    player.seek(3.5);
    expect(nodes.get(40)!.parent).toBe(root);
    player.seek(4.5);
    expect(nodes.get(40)!.parent).toBe(player.getObject(30));
    player.seek(6.5);
    // The clone is gone, so the object falls back to the scene root.
    expect(nodes.get(40)!.parent).toBe(root);
    player.dispose();
  });

  it('keeps world matrices right for reparented and sleeping nodes', () => {
    const { player, nodes, root } = world();
    player.seek(7);
    root.updateMatrixWorld(true);
    // The mover is at x = 7; the hopper keeps its own local origin under it.
    expect(new THREE.Vector3().setFromMatrixPosition(nodes.get(4)!.matrixWorld).x).toBeCloseTo(7, 6);
    player.seek(5.5);
    root.updateMatrixWorld(true);
    expect(new THREE.Vector3().setFromMatrixPosition(nodes.get(4)!.matrixWorld).x).toBeCloseTo(5.5, 6);
    player.seek(2);
    root.updateMatrixWorld(true);
    expect(new THREE.Vector3().setFromMatrixPosition(nodes.get(4)!.matrixWorld).x).toBeCloseTo(0, 6);
    player.dispose();
  });
});

describe('ReplayPlayer sleeping', () => {
  it('sleeps a node while its tracks hold and wakes it when they move', () => {
    const { player, nodes, root } = world();
    const pauser = nodes.get(8)!;

    player.seek(1);
    expect(pauser.matrixAutoUpdate).toBe(false);
    player.seek(3);
    expect(pauser.matrixAutoUpdate).toBe(true);
    expect(pauser.position.x).toBeGreaterThan(1);
    expect(pauser.position.x).toBeLessThan(8);

    // After the last write its matrix is composed once and then left alone.
    player.seek(5);
    expect(pauser.matrixAutoUpdate).toBe(false);
    expect(pauser.matrix.elements[12]).toBeCloseTo(8, 6);
    root.updateMatrixWorld(true);
    expect(new THREE.Vector3().setFromMatrixPosition(pauser.matrixWorld).toArray()).toEqual([expect.closeTo(8, 6), expect.closeTo(2, 6), expect.closeTo(3, 6)]);

    // Backwards wakes it again.
    player.seek(3);
    expect(pauser.matrixAutoUpdate).toBe(true);
    player.seek(0.5);
    expect(pauser.matrixAutoUpdate).toBe(false);
    expect(pauser.position.toArray()).toEqual([1, 1, 1]);
    player.dispose();
  });

  it('does not touch a sleeping node until the playhead leaves its hold', () => {
    const { player, nodes } = world();
    const pauser = nodes.get(8)!;
    player.seek(4.5);
    pauser.position.set(123, 0, 0); // stands in for any change a frame would otherwise have to undo
    player.seek(5);
    player.seek(9);
    expect(pauser.position.x).toBe(123);
    player.seek(3);
    expect(pauser.position.x).not.toBe(123);
    player.dispose();
  });

  it('wakes a sleeping node in a forward step that reaches the end of its hold', () => {
    const { player, nodes } = world();
    const pauser = nodes.get(8)!;
    player.playing = true;
    player.speed = 1;
    let wokeAt = -1;
    for (let frame = 0; frame < 600 && wokeAt < 0; frame++) {
      player.update(1 / 60);
      if (pauser.matrixAutoUpdate) wokeAt = player.currentTime;
    }
    expect(wokeAt).toBeGreaterThanOrEqual(2);
    expect(wokeAt).toBeLessThan(2.05);
    player.dispose();
  });
});

describe('ReplayPlayer moved signal', () => {
  /** pauser (moves 2-4), blinker (hidden 2-4) and a hidden group with a mover inside. */
  function quiet() {
    const root = node(null, 'root');
    const pauser = node(8, 'pauser');
    const blinker = node(7, 'blinker');
    const hiddenGroup = node(9, 'hiddenGroup');
    const hiddenMover = node(10, 'hiddenMover');
    hiddenGroup.add(hiddenMover);
    hiddenGroup.userData.isHidden = true;
    hiddenGroup.visible = false;
    root.add(pauser, blinker, hiddenGroup);
    const data = parseReplay(
      buildReplay({
        duration: 20,
        objects: [...[8, 7, 9, 10].map((id) => ({ id, kind: SCENE })), { id: 20, kind: SPAWNED, template: 7, spawn: 12 }],
        events: [
          { time: 6, type: HIDE, objectId: 7 },
          { time: 8, type: SHOW, objectId: 7 },
          { time: 9, type: HIDE, objectId: 9 },
          { time: 12, type: SPAWN, objectId: 20, a: 7 },
        ],
        tracks: [
          { objectId: 8, channel: 0, times: [0, 2, 4, 20], values: [1, 1, 1, 1, 1, 1, 8, 2, 3, 8, 2, 3], outTangents: [0, 0, 0, 3.5, 0.5, 1, 0, 0, 0, 0, 0, 0], inTangents: [0, 0, 0, 0, 0, 0, 3.5, 0.5, 1, 0, 0, 0] },
          { objectId: 10, channel: 0, times: [0, 20], values: [0, 0, 0, 5, 0, 0], outTangents: [0.25, 0, 0, 0, 0, 0], inTangents: [0, 0, 0, 0.25, 0, 0] },
        ],
      }),
    );
    return { player: new ReplayPlayer(root, data), root };
  }

  it('reports only frames where something visible moved, appeared, disappeared or was reparented', () => {
    const { player } = quiet();
    player.speed = 1;
    const run = (until: number) => {
      const flags: boolean[] = [];
      while (player.currentTime < until - 1e-9) flags.push(player.update(0.5));
      return flags;
    };
    // The pauser holds until 2, moves until 4 and holds again; frames are half a second apart.
    expect(run(1.5)).toEqual([false, false, false]); // 0.5, 1, 1.5: nothing is moving
    expect(run(2.5)).toEqual([true, true]); // 2, 2.5: moving
    expect(run(4.5)).toEqual([true, true, true, false]); // 3, 3.5, 4 (the last write), 4.5 (asleep)
    expect(run(5.5)).toEqual([false, false]);
    expect(run(6.5)).toEqual([true, false]); // 6: the blinker hides
    expect(run(7.5)).toEqual([false, false]);
    expect(run(8.5)).toEqual([true, false]); // 8: it is shown again
    expect(run(11.5)).toEqual([false, false, false, false, false, false]); // a mover inside a hidden group is never reported
    expect(run(12.5)).toEqual([true, false]); // 12: a clone appears
    player.dispose();
  });

  it('reports nothing while paused at one time, and something after a seek', () => {
    const { player } = quiet();
    player.playing = false;
    expect(player.update(1 / 60)).toBe(false);
    expect(player.update(1 / 60)).toBe(false);
    expect(player.seek(3)).toBe(true);
    expect(player.update(1 / 60)).toBe(false);
    player.dispose();
  });
});
