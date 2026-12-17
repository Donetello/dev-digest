import PQueue from 'p-queue';
import { eq, inArray } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import * as t from '../db/schema.js';
import { TimeoutError, withRetry } from './resilience.js';

/**
 * JobRunner — async work (clone, PR import, indexing, polling) on a
 * concurrency-limited p-queue, mirrored into the `jobs` table with
 * timeouts + retry/backoff.
 *
 * Handlers are registered by kind. enqueue() inserts a `jobs` row, schedules
 * the handler on the queue, and updates status/attempts/error as it runs.
 *
 * The queue lives in memory only: a row left `queued`/`running` by a process
 * that died is never picked up again. `failInterrupted()` (called on boot)
 * marks such rows failed.
 */

export interface JobContext {
  jobId: string;
  /**
   * Aborted when the attempt exceeds the job's timeout. Cooperative only:
   * a handler that does not watch the signal (or pass it on to the I/O it
   * starts) KEEPS RUNNING after the job is marked failed — JavaScript has no
   * way to force-stop a promise. The runner then releases the queue slot, so
   * such a handler runs outside the concurrency limit until it returns.
   */
  signal: AbortSignal;
}

export type JobHandler = (payload: unknown, ctx: JobContext) => Promise<void>;

export interface JobRunnerOptions {
  concurrency?: number;
  /** Limit per attempt for kinds registered without their own (default 120s). */
  timeoutMs?: number;
  retries?: number;
  /** Base of the exponential backoff between attempts (default 250ms). */
  retryBaseDelayMs?: number;
}

export interface JobKindOptions {
  /** Limit per attempt for this kind only, instead of the runner's. */
  timeoutMs?: number;
}

interface RegisteredJob {
  handler: JobHandler;
  timeoutMs: number;
}

export interface EnqueuedJob {
  id: string;
  /**
   * Resolves when the job finishes, rejects if it ultimately fails. Safe to
   * ignore: the failure is recorded on the `jobs` row either way.
   */
  done: Promise<void>;
}

/** Error text written to rows failed by `failInterrupted()`. */
export const JOB_INTERRUPTED_ERROR = 'Interrupted: the server stopped before this job finished';

export class JobRunner {
  private queue: PQueue;
  private handlers = new Map<string, RegisteredJob>();
  private timeoutMs: number;
  private retries: number;
  private retryBaseDelayMs: number;

  constructor(
    private db: Db,
    opts: JobRunnerOptions = {},
  ) {
    this.queue = new PQueue({ concurrency: opts.concurrency ?? 3 });
    this.timeoutMs = opts.timeoutMs ?? 120_000;
    this.retries = opts.retries ?? 2;
    this.retryBaseDelayMs = opts.retryBaseDelayMs ?? 250;
  }

  register(kind: string, handler: JobHandler, opts: JobKindOptions = {}): void {
    this.handlers.set(kind, { handler, timeoutMs: opts.timeoutMs ?? this.timeoutMs });
  }

  async enqueue(workspaceId: string, kind: string, payload: unknown): Promise<EnqueuedJob> {
    const registered = this.handlers.get(kind);
    if (!registered) throw new Error(`No job handler registered for kind '${kind}'`);

    const [row] = await this.db
      .insert(t.jobs)
      .values({ workspaceId, kind, payload: payload as object, status: 'queued' })
      .returning({ id: t.jobs.id });
    const jobId = row!.id;

    const done = this.queue.add(async () => {
      await this.db
        .update(t.jobs)
        .set({ status: 'running', startedAt: new Date() })
        .where(eq(t.jobs.id, jobId));
      try {
        let attempt = 0;
        // Transient failures (429 / 5xx / network) are retried with backoff. A
        // timeout is NOT retried (TimeoutError carries no status): the handler
        // may have ignored the abort signal and still be working, and a retry
        // would start a second copy of the same work next to it.
        await withRetry(
          async () => {
            attempt += 1;
            // Recorded BEFORE the attempt so the row shows how many tries were
            // started, whether the job then succeeds, fails or the process dies.
            await this.db.update(t.jobs).set({ attempts: attempt }).where(eq(t.jobs.id, jobId));
            await this.runAttempt(registered, payload, jobId);
          },
          { retries: this.retries, baseDelayMs: this.retryBaseDelayMs },
        );
        await this.db
          .update(t.jobs)
          .set({ status: 'done', finishedAt: new Date() })
          .where(eq(t.jobs.id, jobId));
      } catch (err) {
        await this.db
          .update(t.jobs)
          .set({
            status: 'failed',
            finishedAt: new Date(),
            error: (err as Error).message,
          })
          .where(eq(t.jobs.id, jobId));
        throw err;
      }
    }) as Promise<void>;

    // Callers usually drop `done` (fire-and-forget). Without a handler attached
    // here a failed job would surface as an unhandled rejection, which Node
    // treats as fatal. Callers that do await `done` still see the rejection.
    done.catch(() => undefined);

    return { id: jobId, done };
  }

  /**
   * One attempt under the timeout. On timeout the signal is aborted and the
   * attempt rejects with TimeoutError right away — whether or not the handler
   * reacted (see JobContext.signal).
   */
  private async runAttempt(
    { handler, timeoutMs }: RegisteredJob,
    payload: unknown,
    jobId: string,
  ): Promise<void> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          const err = new TimeoutError(timeoutMs);
          controller.abort(err);
          reject(err);
        }, timeoutMs);
      }
    });
    try {
      // `race` also subscribes to the handler's promise, so a handler that
      // rejects late (e.g. because it was aborted) is not an unhandled rejection.
      await Promise.race([
        Promise.resolve().then(() => handler(payload, { jobId, signal: controller.signal })),
        timeout,
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Boot-time recovery: mark every `queued`/`running` row failed. Call it
   * before the process enqueues anything of its own — at that point all such
   * rows belong to a process that is gone, and since the queue is in memory
   * nothing would ever run them. Mirrors `reapStaleRunningRuns` for agent runs
   * (fail, do not re-run); like it, assumes a single API instance per database.
   * Returns the number of rows changed.
   */
  async failInterrupted(): Promise<number> {
    const rows = await this.db
      .update(t.jobs)
      .set({ status: 'failed', finishedAt: new Date(), error: JOB_INTERRUPTED_ERROR })
      .where(inArray(t.jobs.status, ['queued', 'running']))
      .returning({ id: t.jobs.id });
    return rows.length;
  }

  /** Wait for the queue to drain (useful in tests). */
  async onIdle(): Promise<void> {
    await this.queue.onIdle();
  }
}
