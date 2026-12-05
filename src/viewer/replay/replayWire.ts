import type { Replay, ReplayObject, ReplayTrack } from './replayFile';

/**
 * A parsed replay in the form that crosses from the worker that parsed it to the page. A replay's keys
 * are thousands of small typed arrays; sending each separately would copy or transfer thousands of
 * buffers. The wire form packs every track's numbers into two big arrays instead, which are
 * transferred (moved, not copied), and leaves each track holding only where its numbers start. The page
 * gets back views into those two arrays, so a track reads exactly as `parseReplay` made it.
 *
 * The rest of the replay (objects, events, logs) is plain data and is copied by the browser's
 * structured clone as the message is sent.
 */

/** Where one track's numbers are in the packed arrays. */
interface WireTrack {
  dimension: 3 | 4;
  keys: number;
  /** Start in `times`: `keys` times. */
  time: number;
  /** Start in `floats`: `keys * dimension` values, then as many in-tangents, then as many out-tangents. */
  float: number;
}

type WireObject = Omit<ReplayObject, 'position' | 'rotation' | 'scale'> & { position?: WireTrack; rotation?: WireTrack; scale?: WireTrack };

export interface ReplayWire {
  /** Everything of the replay except its objects (the lookup map is rebuilt on arrival). */
  head: Omit<Replay, 'objects' | 'objectsById'>;
  objects: WireObject[];
  times: Float64Array;
  floats: Float32Array;
}

const CHANNELS = ['position', 'rotation', 'scale'] as const;

/** Packs a parsed replay for sending. */
export function toWire(replay: Replay): ReplayWire {
  let timeCount = 0;
  let floatCount = 0;
  for (const object of replay.objects) {
    for (const channel of CHANNELS) {
      const track = object[channel];
      if (!track) continue;
      timeCount += track.times.length;
      floatCount += track.values.length * 3;
    }
  }
  const times = new Float64Array(timeCount);
  const floats = new Float32Array(floatCount);
  let time = 0;
  let float = 0;

  const pack = (track: ReplayTrack): WireTrack => {
    const wire: WireTrack = { dimension: track.dimension, keys: track.times.length, time, float };
    times.set(track.times, time);
    floats.set(track.values, float);
    floats.set(track.inTangents, float + track.values.length);
    floats.set(track.outTangents, float + 2 * track.values.length);
    time += track.times.length;
    float += track.values.length * 3;
    return wire;
  };

  const objects = replay.objects.map((object): WireObject => {
    const { position, rotation, scale, ...rest } = object;
    const wire: WireObject = { ...rest };
    if (position) wire.position = pack(position);
    if (rotation) wire.rotation = pack(rotation);
    if (scale) wire.scale = pack(scale);
    return wire;
  });
  const head: Partial<Replay> = { ...replay };
  delete head.objects;
  delete head.objectsById;
  return { head: head as ReplayWire['head'], objects, times, floats };
}

/** The buffers to move, not copy, when posting the wire form. */
export function wireTransferables(wire: ReplayWire): ArrayBuffer[] {
  return [wire.times.buffer as ArrayBuffer, wire.floats.buffer as ArrayBuffer];
}

/** Rebuilds the replay from its wire form; the tracks are views into the packed arrays. */
export function fromWire(wire: ReplayWire): Replay {
  const unpack = (track: WireTrack): ReplayTrack => {
    const n = track.keys * track.dimension;
    return {
      dimension: track.dimension,
      times: wire.times.subarray(track.time, track.time + track.keys),
      values: wire.floats.subarray(track.float, track.float + n),
      inTangents: wire.floats.subarray(track.float + n, track.float + 2 * n),
      outTangents: wire.floats.subarray(track.float + 2 * n, track.float + 3 * n),
    };
  };
  const objectsById = new Map<number, ReplayObject>();
  const objects = wire.objects.map((wireObject): ReplayObject => {
    const { position, rotation, scale, ...rest } = wireObject;
    const object: ReplayObject = { ...rest };
    if (position) object.position = unpack(position);
    if (rotation) object.rotation = unpack(rotation);
    if (scale) object.scale = unpack(scale);
    objectsById.set(object.objectId, object);
    return object;
  });
  return { ...wire.head, objects, objectsById };
}
