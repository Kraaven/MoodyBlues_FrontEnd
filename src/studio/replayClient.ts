import { downloadResource } from '../api/download';
import type { Replay } from '../viewer/replay/replayFile';
import { reviveError, type ReplayMessage, type ReplayRequest } from './replayJob';
import { fromWire } from '../viewer/replay/replayWire';

/** The part of a Worker the client uses; `new Worker(...)` fits, and so does a test's stand-in. */
export interface ReplayWorkerLike {
  onmessage: ((event: { data: ReplayMessage }) => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
  postMessage: (request: ReplayRequest, transfer: ArrayBuffer[]) => void;
  terminate: () => void;
}

function createWorker(): ReplayWorkerLike {
  return new Worker(new URL('./replayWorker.ts', import.meta.url), { type: 'module' }) as unknown as ReplayWorkerLike;
}

type ReplayDownload = (path: string, onProgress: (received: number, total: number | null) => void, signal?: AbortSignal) => Promise<ArrayBuffer>;

const downloadReplay: ReplayDownload = async (path, onProgress, signal) => (await downloadResource(path, onProgress, signal)).buffer;

/**
 * Downloads a replay on the page (the authenticated download path, so a 401 refresh happens in one
 * place), then transfers the bytes to a Web Worker that parses and packs them, and resolves with the
 * replay. `onProgress` reports the download. Aborting `signal` cancels the download, or ends the worker.
 */
export async function loadReplay(
  path: string,
  onProgress: (received: number, total: number | null) => void,
  signal?: AbortSignal,
  make: () => ReplayWorkerLike = createWorker,
  download: ReplayDownload = downloadReplay,
): Promise<Replay> {
  const buffer = await download(path, onProgress, signal);
  return parseInWorker(buffer, signal, make);
}

function parseInWorker(buffer: ArrayBuffer, signal: AbortSignal | undefined, make: () => ReplayWorkerLike): Promise<Replay> {
  return new Promise<Replay>((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
      return;
    }
    const worker = make();
    const finish = () => {
      signal?.removeEventListener('abort', onAbort);
      worker.terminate();
    };
    const onAbort = () => {
      finish();
      reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    worker.onmessage = ({ data }) => {
      finish();
      if (data.type === 'done') resolve(fromWire(data.wire));
      else reject(reviveError(data.error));
    };
    worker.onerror = (event) => {
      finish();
      reject(new Error(event.message || 'The replay could not be loaded.'));
    };
    worker.postMessage({ buffer }, [buffer]);
  });
}
