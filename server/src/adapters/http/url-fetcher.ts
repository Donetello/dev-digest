/**
 * http adapter — GET one URL for "Import skill from URL".
 *
 * Reads the body as a stream and stops at `maxBytes`, so a huge or endless
 * response never sits in memory; one timeout covers connect, redirects and the
 * body. Never throws: every failure comes back as a reason the service maps to
 * an import error code.
 */
import type { UrlFetcher, UrlFetchResult } from '../../platform/ports.js';

type FetchFn = typeof globalThis.fetch;

export class HttpUrlFetcher implements UrlFetcher {
  /** `fetchImpl` — tests inject a fake; production uses the global fetch. */
  constructor(private readonly fetchImpl: FetchFn = globalThis.fetch) {}

  async fetch(url: string, opts: { maxBytes: number; timeoutMs: number }): Promise<UrlFetchResult> {
    const signal = AbortSignal.timeout(opts.timeoutMs);
    try {
      const res = await this.fetchImpl(url, {
        signal,
        redirect: 'follow',
        headers: { accept: 'text/markdown, text/plain, application/zip;q=0.9, */*;q=0.5' },
      });
      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        return { ok: false, reason: 'http_error', status: res.status };
      }
      const declared = Number(res.headers.get('content-length'));
      if (Number.isFinite(declared) && declared > opts.maxBytes) {
        await res.body?.cancel().catch(() => {});
        return { ok: false, reason: 'too_large' };
      }
      const bytes = await readCapped(res, opts.maxBytes);
      if (!bytes) return { ok: false, reason: 'too_large' };
      return { ok: true, bytes, contentType: res.headers.get('content-type') };
    } catch {
      if (signal.aborted) return { ok: false, reason: 'timeout' };
      return { ok: false, reason: 'network' };
    }
  }
}

/** The whole body, or null as soon as it grows past `max` (the rest is not read). */
async function readCapped(res: Response, max: number): Promise<Buffer | null> {
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks, total);
}
