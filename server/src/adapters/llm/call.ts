import { withRetry, TimeoutError, type RetryOptions } from '../../platform/resilience.js';

/**
 * Call policy shared by the LLM adapters (S-13):
 * - a deadline that ABORTS the HTTP request (a timed-out completion must not
 *   keep running and billing);
 * - one retry layer: the SDK clients are built with `maxRetries: 0` and
 *   `withRetry` is the only place an attempt is repeated.
 */
export interface LlmProviderOptions {
  /** Transport override — tests inject a fake; production uses the SDK default. */
  fetch?: typeof fetch;
  /** Default deadline per request when the call does not pass `timeoutMs`. */
  timeoutMs?: number;
  /** Backoff tuning for the (only) retry layer. */
  retry?: Pick<RetryOptions, 'retries' | 'baseDelayMs' | 'maxDelayMs'>;
}

export interface LlmCallPolicy {
  timeoutMs: number;
  retry?: LlmProviderOptions['retry'];
  /** True for a connection failure (no HTTP status) that is worth retrying. */
  isConnectionError: (err: unknown) => boolean;
}

function statusOf(err: unknown): number | undefined {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : undefined;
}

/** Run `fn` with an AbortSignal that fires when `ms` passes. `ms <= 0` = no deadline. */
export async function withDeadline<T>(
  ms: number,
  fn: (signal: AbortSignal | undefined) => Promise<T>,
): Promise<T> {
  if (!ms || ms <= 0) return fn(undefined);
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new TimeoutError(ms));
    }, ms);
  });
  const work = fn(controller.signal);
  // After a timeout the aborted request rejects too; nobody awaits it any more.
  work.catch(() => undefined);
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** One LLM request: deadline + abort per attempt, retried on 429 / 5xx / connection failure. */
export function llmCall<T>(
  policy: LlmCallPolicy,
  fn: (signal: AbortSignal | undefined) => Promise<T>,
): Promise<T> {
  return withRetry(() => withDeadline(policy.timeoutMs, fn), {
    ...policy.retry,
    isRetryable: (err) => {
      if (err instanceof TimeoutError) return false;
      const status = statusOf(err);
      if (status !== undefined) return status === 429 || status >= 500;
      return policy.isConnectionError(err);
    },
  });
}
