import { runReplayJob, type ReplayMessage, type ReplayRequest } from './replayJob';

/**
 * The replay worker: parses and packs a replay off the page's thread, so a long recording never
 * stalls the page. The page does the (authenticated) download; all this does is connect
 * `runReplayJob` to this worker's message port.
 */
interface Port {
  onmessage: ((event: MessageEvent<ReplayRequest>) => void) | null;
  postMessage: (message: ReplayMessage, transfer: ArrayBuffer[]) => void;
}
const port = self as unknown as Port;

port.onmessage = (event) => {
  runReplayJob(event.data, { post: (message, transfer = []) => port.postMessage(message, transfer) });
};
