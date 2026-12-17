import { describe, it, expect } from 'vitest';
import { JobRunner } from '../src/platform/jobs.js';
import type { Db } from '../src/db/client.js';

/**
 * JobRunner contract, hermetic: the `jobs` table is replaced by a recorder that
 * applies every `update().set(patch)` to one in-memory row (each test enqueues
 * exactly one job).
 */
function fakeDb(opts: { failAttemptsWrite?: boolean } = {}) {
  const row: Record<string, unknown> = { status: 'queued', attempts: 0, error: null };
  const patches: Record<string, unknown>[] = [];
  const db = {
    insert: () => ({
      values: () => ({ returning: async () => [{ id: 'job-1' }] }),
    }),
    update: () => ({
      set: (patch: Record<string, unknown>) => ({
        where: async () => {
          if (opts.failAttemptsWrite && 'attempts' in patch) throw new Error('db write failed');
          patches.push(patch);
          Object.assign(row, patch);
        },
      }),
    }),
  };
  return { db: db as unknown as Db, row, patches };
}

const transient = () => Object.assign(new Error('upstream 503'), { status: 503 });
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Collect unhandled rejections raised while `fn` runs (plus one macrotask). */
async function unhandledDuring(fn: () => Promise<void>): Promise<unknown[]> {
  const seen: unknown[] = [];
  const onUnhandled = (reason: unknown) => seen.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    await fn();
    await sleep(20);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
  return seen;
}

describe('JobRunner', () => {
  it('runs a registered handler and marks the row done after one attempt', async () => {
    const { db, row } = fakeDb();
    const jobs = new JobRunner(db);
    let got: unknown;
    jobs.register('k', async (payload) => {
      got = payload;
    });
    const job = await jobs.enqueue('ws', 'k', { a: 1 });
    await job.done;
    expect(got).toEqual({ a: 1 });
    expect(row.status).toBe('done');
    expect(row.attempts).toBe(1);
  });

  it('rejects enqueue for an unregistered kind', async () => {
    const jobs = new JobRunner(fakeDb().db);
    await expect(jobs.enqueue('ws', 'nope', {})).rejects.toThrow(/No job handler/);
  });

  it('counts every attempt: two transient failures then success → attempts = 3', async () => {
    const { db, row } = fakeDb();
    const jobs = new JobRunner(db, { retries: 2, retryBaseDelayMs: 1 });
    let calls = 0;
    jobs.register('k', async () => {
      calls++;
      if (calls < 3) throw transient();
    });
    await (await jobs.enqueue('ws', 'k', {})).done;
    expect(calls).toBe(3);
    expect(row.status).toBe('done');
    expect(row.attempts).toBe(3);
  });

  it('records the attempt of a job that fails on its first, non-retryable try', async () => {
    const { db, row } = fakeDb();
    const jobs = new JobRunner(db, { retries: 2, retryBaseDelayMs: 1 });
    jobs.register('k', async () => {
      throw new Error('boom');
    });
    await expect((await jobs.enqueue('ws', 'k', {})).done).rejects.toThrow('boom');
    expect(row.status).toBe('failed');
    expect(row.error).toBe('boom');
    expect(row.attempts).toBe(1);
  });

  it('counts the last attempt when retries are exhausted', async () => {
    const { db, row } = fakeDb();
    const jobs = new JobRunner(db, { retries: 2, retryBaseDelayMs: 1 });
    jobs.register('k', async () => {
      throw transient();
    });
    await expect((await jobs.enqueue('ws', 'k', {})).done).rejects.toThrow('upstream 503');
    expect(row.status).toBe('failed');
    expect(row.attempts).toBe(3);
  });

  it('on timeout: aborts the signal handed to the handler and fails the job as timed out', async () => {
    const { db, row } = fakeDb();
    const jobs = new JobRunner(db, { timeoutMs: 30, retries: 2, retryBaseDelayMs: 1 });
    let signal: AbortSignal | undefined;
    let stoppedByAbort = false;
    let calls = 0;
    jobs.register('k', (_payload, ctx) => {
      calls++;
      signal = ctx.signal;
      return new Promise<void>((_resolve, reject) => {
        signal?.addEventListener('abort', () => {
          stoppedByAbort = true;
          reject(new Error('aborted'));
        });
      });
    });
    await expect((await jobs.enqueue('ws', 'k', {})).done).rejects.toThrow(/timed out after 30ms/);
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal!.aborted).toBe(true);
    expect(stoppedByAbort).toBe(true);
    expect(row.status).toBe('failed');
    expect(row.error).toMatch(/timed out after 30ms/);
    // A timeout is terminal: the handler may have ignored the signal and still
    // be running, so a retry could start a second concurrent copy of the work.
    expect(calls).toBe(1);
    expect(row.attempts).toBe(1);
  });

  it('a kind registered with its own timeout may run past the shared limit', async () => {
    const { db, row } = fakeDb();
    const jobs = new JobRunner(db, { timeoutMs: 30 });
    jobs.register('heavy', () => sleep(90), { timeoutMs: 5_000 });
    await (await jobs.enqueue('ws', 'heavy', {})).done;
    expect(row.status).toBe('done');
  });

  it('a kind with its own timeout is still stopped when it exceeds that one', async () => {
    const { db, row } = fakeDb();
    const jobs = new JobRunner(db, { timeoutMs: 5_000 });
    jobs.register('quick', () => sleep(1_000), { timeoutMs: 30 });
    await expect((await jobs.enqueue('ws', 'quick', {})).done).rejects.toThrow(/timed out after 30ms/);
    expect(row.status).toBe('failed');
  });

  it('does not abort the signal of a handler that finishes in time', async () => {
    const jobs = new JobRunner(fakeDb().db, { timeoutMs: 1000 });
    let signal: AbortSignal | undefined;
    jobs.register('k', async (_payload, ctx) => {
      signal = ctx.signal;
    });
    await (await jobs.enqueue('ws', 'k', {})).done;
    await sleep(10);
    expect(signal?.aborted).toBe(false);
  });

  it('a failed job whose `done` nobody awaits does not raise an unhandled rejection', async () => {
    const { db, row } = fakeDb();
    const jobs = new JobRunner(db, { retries: 0 });
    jobs.register('k', async () => {
      throw new Error('boom');
    });
    const unhandled = await unhandledDuring(async () => {
      await jobs.enqueue('ws', 'k', {}); // `done` deliberately dropped, like the real callers do
      await jobs.onIdle();
    });
    expect(row.status).toBe('failed');
    expect(unhandled).toEqual([]);
  });

  it('a failing attempts-bookkeeping write fails the job instead of raising an unhandled rejection', async () => {
    const { db } = fakeDb({ failAttemptsWrite: true });
    const jobs = new JobRunner(db, { retries: 2, retryBaseDelayMs: 1 });
    let calls = 0;
    jobs.register('k', async () => {
      calls++;
      if (calls === 1) throw transient();
    });
    let outcome: unknown;
    const unhandled = await unhandledDuring(async () => {
      const job = await jobs.enqueue('ws', 'k', {});
      outcome = await job.done.then(
        () => 'resolved',
        (err: Error) => err.message,
      );
    });
    expect(unhandled).toEqual([]);
    expect(outcome).toBe('db write failed');
  });
});
