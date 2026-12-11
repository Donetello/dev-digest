import type { ApiClient } from './api/client.js';
import { ApiError, isTransient } from './api/errors.js';
import type { RunResult } from './api/schemas.js';
import { logError } from './log.js';

export interface PollPolicy {
  firstMs: number;
  factor: number;
  maxMs: number;
  maxConsecutiveErrors: number;
}

export const DEFAULT_POLL: PollPolicy = { firstMs: 2_000, factor: 1.5, maxMs: 10_000, maxConsecutiveErrors: 3 };

export type WaitOutcome =
  | { kind: 'finished'; result: RunResult } // status done | failed | cancelled | unknown
  | { kind: 'timeout'; last: RunResult | null; waitedMs: number }
  | { kind: 'aborted' }
  | { kind: 'api_error'; error: ApiError };

export interface WaitOptions {
  timeoutMs: number;
  signal: AbortSignal;
  poll?: PollPolicy;
  onProgress?: (elapsedMs: number, last: RunResult | null) => Promise<void> | void;
}

/** Resolves true after `ms`, or false at once when the signal aborts. */
function sleep(ms: number, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve(false);
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** Polls GET /runs/:id/result with backoff until the run leaves `running`, the deadline passes or the signal aborts. */
export async function waitForRun(api: ApiClient, runId: string, o: WaitOptions): Promise<WaitOutcome> {
  const policy = o.poll ?? DEFAULT_POLL;
  const start = Date.now();
  const deadline = start + o.timeoutMs;
  let delay = policy.firstMs;
  let errors = 0;
  let last: RunResult | null = null;

  for (;;) {
    if (o.signal.aborted) return { kind: 'aborted' };
    let pause = delay;
    try {
      const result = await api.getRunResult(runId);
      errors = 0;
      last = result;
      if (result.status !== 'running') return { kind: 'finished', result };
      if (o.onProgress) {
        try {
          await o.onProgress(Date.now() - start, last);
        } catch (e) {
          logError('progress callback failed', { message: e instanceof Error ? e.message.slice(0, 100) : 'unknown' });
        }
      }
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      if (e.kind === 'rate_limited') {
        if (e.detail.retryAfterSeconds !== undefined) pause = e.detail.retryAfterSeconds * 1000;
      } else if (isTransient(e)) {
        errors += 1;
        if (errors >= policy.maxConsecutiveErrors) return { kind: 'api_error', error: e };
      } else {
        return { kind: 'api_error', error: e };
      }
    }
    if (o.signal.aborted) return { kind: 'aborted' };
    const now = Date.now();
    if (now >= deadline) return { kind: 'timeout', last, waitedMs: now - start };
    const slept = await sleep(Math.min(pause, deadline - now), o.signal);
    if (!slept) return { kind: 'aborted' };
    delay = Math.min(delay * policy.factor, policy.maxMs);
  }
}
