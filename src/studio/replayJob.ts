import { parseReplay, ReplayFormatError, type Replay } from '../viewer/replay/replayFile';
import { toWire, wireTransferables, type ReplayWire } from '../viewer/replay/replayWire';

/**
 * What the replay worker does and says, apart from the worker itself: `replayWorker.ts` is only the
 * wrapper that connects this to `postMessage`, so the work and the messages are tested without a
 * real Worker. The page downloads the replay (through the authenticated path, so session refresh
 * happens in one place only) and transfers the bytes here. One worker loads one replay: it parses
 * and packs it, then posts the result, or the error.
 */

export interface ReplayRequest {
  /** The downloaded replay file; transferred to the worker, not copied. */
  buffer: ArrayBuffer;
}

/** An error in a form a message can carry; {@link reviveError} makes the page's own error from it. */
export interface WireError {
  kind: 'format' | 'abort' | 'other';
  message: string;
}

export type ReplayMessage = { type: 'done'; wire: ReplayWire } | { type: 'error'; error: WireError };

export interface ReplayJobDeps {
  /** Sends a message to the page; `transfer` lists buffers that move with it. */
  post: (message: ReplayMessage, transfer?: ArrayBuffer[]) => void;
}

export function describeError(err: unknown): WireError {
  if (err instanceof ReplayFormatError) return { kind: 'format', message: err.message };
  if (err instanceof DOMException && err.name === 'AbortError') return { kind: 'abort', message: err.message };
  return { kind: 'other', message: err instanceof Error ? err.message : String(err) };
}

/** The error the page throws for one the worker described. */
export function reviveError(error: WireError): Error {
  if (error.kind === 'format') return new ReplayFormatError(error.message);
  if (error.kind === 'abort') return new DOMException(error.message, 'AbortError');
  return new Error(error.message);
}

/** Parses and packs the replay and posts the result; never throws (a failure is posted as an error message). */
export function runReplayJob({ buffer }: ReplayRequest, { post }: ReplayJobDeps): void {
  let replay: Replay;
  try {
    replay = parseReplay(buffer);
  } catch (err) {
    post({ type: 'error', error: describeError(err) });
    return;
  }
  const wire = toWire(replay);
  post({ type: 'done', wire }, wireTransferables(wire));
}
