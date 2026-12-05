import { describe, expect, it, vi } from 'vitest';
import { parseReplay, ReplayFormatError, ReplayObjectKind } from '../viewer/replay/replayFile';
import { loadReplay, type ReplayWorkerLike } from './replayClient';
import { describeError, reviveError, runReplayJob, type ReplayMessage, type ReplayRequest } from './replayJob';
import { fromWire, toWire, wireTransferables } from '../viewer/replay/replayWire';
import { buildReplay } from '../viewer/replay/testReplay';

/** A replay with every kind of track (position, rotation, scale), plus events and logs. */
function sample(): ArrayBuffer {
  return buildReplay({
    duration: 40,
    objects: [
      { id: 1, kind: ReplayObjectKind.Scene },
      { id: 2, kind: ReplayObjectKind.Scene },
      { id: 10, kind: ReplayObjectKind.Spawned, template: 3, spawn: 5, del: 30 },
    ],
    events: [
      { time: 5, type: 1, objectId: 10, a: 3 },
      { time: 12, type: 4, objectId: 2 },
    ],
    logs: [
      { time: 1, level: 1, color: 0, text: 'hello' },
      { time: 2, level: 3, color: 2, text: 'naïve ✓' },
    ],
    tracks: [
      { objectId: 1, channel: 0, times: [0, 10, 25], values: [0, 0, 0, 1, 2, 3, 4, 5, 6], outTangents: [1, 0, 0, 0.5, 0.5, 0.5, 0, 0, 0] },
      { objectId: 1, channel: 1, times: [0, 20], values: [0, 0, 0, 1, 0, 0.7071, 0, 0.7071] },
      { objectId: 2, channel: 2, times: [0, 4, 8, 16], values: [1, 1, 1, 2, 2, 2, 2, 2, 2, 1, 1, 1] },
      { objectId: 10, channel: 0, times: [5, 6], values: [0, 1, 0, 0, 1, 1] },
    ],
  });
}

describe('replay wire form', () => {
  it('rebuilds exactly what parseReplay made', () => {
    const replay = parseReplay(sample());
    const rebuilt = fromWire(toWire(replay));
    expect(rebuilt).toEqual(replay);
    expect(rebuilt.objectsById.get(10)).toBe(rebuilt.objects[2]);
    expect(rebuilt.objects[0].position?.times).toBeInstanceOf(Float64Array);
    expect(rebuilt.objects[0].rotation?.dimension).toBe(4);
  });

  it('survives a structured clone with the two packed buffers transferred, not copied', () => {
    const replay = parseReplay(sample());
    const wire = toWire(replay);
    const [timesBuffer, floatsBuffer] = wireTransferables(wire);
    expect(wireTransferables(wire)).toHaveLength(2);
    const received = structuredClone(wire, { transfer: wireTransferables(wire) });
    // The sender's buffers are detached by the transfer.
    expect(timesBuffer.byteLength).toBe(0);
    expect(floatsBuffer.byteLength).toBe(0);
    expect(fromWire(received)).toEqual(replay);
  });

  it('packs a replay with no tracks', () => {
    const replay = parseReplay(buildReplay({ objects: [{ id: 1, kind: ReplayObjectKind.Scene }] }));
    expect(fromWire(toWire(replay))).toEqual(replay);
  });
});

describe('runReplayJob', () => {
  function run(buffer: ArrayBuffer) {
    const posted: { message: ReplayMessage; transfer?: ArrayBuffer[] }[] = [];
    runReplayJob({ buffer }, { post: (message, transfer) => posted.push({ message, transfer }) });
    return posted;
  }

  it('posts a result identical to the main-thread parse, with its buffers transferred', () => {
    const buffer = sample();
    const expected = parseReplay(buffer.slice(0));
    const posted = run(buffer);
    expect(posted).toHaveLength(1);
    expect(posted[0].message.type).toBe('done');
    expect(posted[0].transfer).toHaveLength(2);
    if (posted[0].message.type !== 'done') throw new Error('unreachable');
    expect(fromWire(posted[0].message.wire)).toEqual(expected);
  });

  it('posts a damaged file as a format error and never throws', () => {
    const posted = run(new ArrayBuffer(8));
    expect(posted[0].message).toMatchObject({ type: 'error', error: { kind: 'format' } });
  });
});

describe('errors across the worker boundary', () => {
  it('come back as the page’s own error types', () => {
    expect(reviveError(describeError(new ReplayFormatError('damaged')))).toBeInstanceOf(ReplayFormatError);
    const abort = reviveError(describeError(new DOMException('stop', 'AbortError')));
    expect((abort as DOMException).name).toBe('AbortError');
    expect(reviveError(describeError(new TypeError('boom'))).message).toBe('boom');
  });
});

/** A stand-in Worker that runs the job in-process, as the real worker would on its side of the port. */
function inProcessWorker(): ReplayWorkerLike & { terminated: boolean; received: ArrayBuffer | null } {
  const worker: ReplayWorkerLike & { terminated: boolean; received: ArrayBuffer | null } = {
    terminated: false,
    received: null,
    onmessage: null,
    onerror: null,
    postMessage: (request: ReplayRequest, transfer) => {
      const moved = structuredClone(request, { transfer });
      worker.received = moved.buffer;
      runReplayJob(moved, { post: (message, t) => worker.onmessage?.({ data: structuredClone(message, { transfer: t }) }) });
    },
    terminate: () => {
      worker.terminated = true;
    },
  };
  return worker;
}

describe('loadReplay', () => {
  it('downloads on the page, reports progress, transfers the bytes to the worker and resolves with the replay', async () => {
    const buffer = sample();
    const expected = parseReplay(buffer.slice(0));
    const progress = vi.fn();
    const worker = inProcessWorker();
    const download = vi.fn(async (_path: string, onProgress: (r: number, t: number | null) => void) => {
      onProgress(10, 100);
      return buffer;
    });
    const replay = await loadReplay('/replay', progress, undefined, () => worker, download);
    expect(download).toHaveBeenCalledWith('/replay', progress, undefined);
    expect(progress).toHaveBeenCalledWith(10, 100);
    expect(worker.received).not.toBeNull();
    // The page's copy was transferred away, not cloned.
    expect(buffer.byteLength).toBe(0);
    expect(replay).toEqual(expected);
    expect(worker.terminated).toBe(true);
  });

  it('rejects with the revived error', async () => {
    const worker = inProcessWorker();
    await expect(loadReplay('/replay', () => undefined, undefined, () => worker, async () => new ArrayBuffer(8))).rejects.toBeInstanceOf(ReplayFormatError);
    expect(worker.terminated).toBe(true);
  });

  it('passes a failed download through and never starts a worker', async () => {
    const make = vi.fn(() => inProcessWorker());
    await expect(
      loadReplay('/replay', () => undefined, undefined, make, async () => {
        throw new Error('No such replay.');
      }),
    ).rejects.toThrow('No such replay.');
    expect(make).not.toHaveBeenCalled();
  });

  it('passes the abort signal to the download', async () => {
    const controller = new AbortController();
    const download = vi.fn((_p: string, _o: unknown, signal?: AbortSignal) => new Promise<ArrayBuffer>((_res, reject) => signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))));
    const promise = loadReplay('/replay', () => undefined, controller.signal, () => inProcessWorker(), download);
    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('ends the worker when aborted while parsing', async () => {
    const controller = new AbortController();
    const worker: ReplayWorkerLike & { terminated: boolean } = { terminated: false, onmessage: null, onerror: null, postMessage: () => undefined, terminate: () => void (worker.terminated = true) };
    const promise = loadReplay('/replay', () => undefined, controller.signal, () => worker, async () => new ArrayBuffer(8));
    await Promise.resolve();
    await Promise.resolve();
    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    expect(worker.terminated).toBe(true);
  });
});
