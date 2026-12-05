import { apiFetch } from './client';

// Kept apart from the queries so a Web Worker can download without loading the query layer.

/** A finished download and the response headers that decide whether it may be cached. */
export interface Download {
  buffer: ArrayBuffer;
  /** True when the server marked this exact response as never changing (a final scene revision). */
  immutable: boolean;
}

/**
 * Downloads a binary resource with progress (bytes received, total if the server sent it).
 * `priority: 'low'` is for background fetches.
 */
export async function downloadResource(
  path: string,
  onProgress?: (received: number, total: number | null) => void,
  signal?: AbortSignal,
  priority?: 'low' | 'high' | 'auto',
): Promise<Download> {
  const res = await apiFetch(path, { signal, priority });
  const immutable = (res.headers.get('Cache-Control') ?? '').includes('immutable');
  // The scene and the replay are served compressed: Content-Length is then the wire size, while the stream we read
  // is already decoded, so the backend states the decoded size separately.
  const decoded = res.headers.get('X-MoodyBlues-Decoded-Length');
  const lengthHeader = res.headers.get('Content-Length');
  const total = decoded ? Number(decoded) : lengthHeader && !res.headers.get('Content-Encoding') ? Number(lengthHeader) : null;
  if (!res.body || !onProgress) return { buffer: await res.arrayBuffer(), immutable };

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    onProgress(received, total);
  }

  const out = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { buffer: out.buffer, immutable };
}
