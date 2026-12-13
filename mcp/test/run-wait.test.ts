import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../src/api/client.js';
import type { RunResult } from '../src/api/schemas.js';
import { waitForRun } from '../src/run-wait.js';
import { fakeApi, type FakeReply } from './helpers/fake-api.js';

const ID = '44444444-4444-4444-8444-444444444444';
const PATH = `GET /runs/${ID}/result`;

const run = (status: RunResult['status']): FakeReply => ({
  json: {
    run_id: ID, status, error: null, pr_id: null, pr_number: null, repo_full_name: null,
    agent_id: null, agent_name: null, ran_at: 'x', duration_ms: null, review: null,
  },
});

function setup(script: (n: number) => FakeReply) {
  const api = fakeApi({ [PATH]: (n) => script(n) });
  const times: number[] = [];
  const origin = Date.now();
  const wrapped = {
    ...api,
    fetch: (input: string, init?: RequestInit) => {
      times.push(Date.now() - origin);
      return api.fetch(input, init);
    },
  };
  return { api, times, client: new ApiClient({ apiUrl: 'http://127.0.0.1:3001', fetch: wrapped.fetch }) };
}

const POLL = { firstMs: 2000, factor: 1.5, maxMs: 10_000, maxConsecutiveErrors: 3 };

describe('waitForRun', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('polls running, running, done at 0, 2000, 5000 ms and reports progress twice', async () => {
    const { client, times } = setup((n) => (n < 3 ? run('running') : run('done')));
    const progress: number[] = [];
    const p = waitForRun(client, ID, {
      timeoutMs: 600_000,
      signal: new AbortController().signal,
      poll: POLL,
      onProgress: (ms) => void progress.push(ms),
    });
    await vi.advanceTimersByTimeAsync(10_000);
    const out = await p;
    expect(out.kind).toBe('finished');
    expect(times).toEqual([0, 2000, 5000]);
    expect(progress).toHaveLength(2);
    expect(progress[1]).toBeGreaterThan(progress[0]!);
  });

  it('times out and stops polling after the deadline', async () => {
    const { client, api } = setup(() => run('running'));
    const p = waitForRun(client, ID, { timeoutMs: 10_000, signal: new AbortController().signal, poll: POLL });
    await vi.advanceTimersByTimeAsync(10_000);
    const out = await p;
    expect(out.kind).toBe('timeout');
    if (out.kind === 'timeout') expect(out.waitedMs).toBeGreaterThanOrEqual(10_000);
    const polls = api.count(PATH);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.count(PATH)).toBe(polls);
  });

  it('aborts during sleep without another poll', async () => {
    const { client, api } = setup(() => run('running'));
    const ac = new AbortController();
    const p = waitForRun(client, ID, { timeoutMs: 600_000, signal: ac.signal, poll: POLL });
    await vi.advanceTimersByTimeAsync(500);
    ac.abort();
    expect(await p).toEqual({ kind: 'aborted' });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.count(PATH)).toBe(1);
  });

  it('honours retry-after on 429 and then finishes', async () => {
    const { client, times } = setup((n) =>
      n === 1 ? { status: 429, headers: { 'retry-after': '5' }, json: { error: { code: 'rate_limited', message: 'x' } } } : run('done'),
    );
    const p = waitForRun(client, ID, { timeoutMs: 600_000, signal: new AbortController().signal, poll: POLL });
    await vi.advanceTimersByTimeAsync(10_000);
    expect((await p).kind).toBe('finished');
    expect(times).toEqual([0, 5000]);
  });

  it('gives up after three unreachable in a row', async () => {
    const { client } = setup(() => ({ reject: new Error('down') }));
    const p = waitForRun(client, ID, { timeoutMs: 600_000, signal: new AbortController().signal, poll: POLL });
    await vi.advanceTimersByTimeAsync(60_000);
    const out = await p;
    expect(out.kind).toBe('api_error');
  });

  it('resets the error counter after a successful poll', async () => {
    const script = [{ reject: new Error('down') }, run('running'), { reject: new Error('down') }, run('done')];
    const { client } = setup((n) => script[n - 1]!);
    const p = waitForRun(client, ID, { timeoutMs: 600_000, signal: new AbortController().signal, poll: { ...POLL, maxConsecutiveErrors: 2 } });
    await vi.advanceTimersByTimeAsync(60_000);
    expect((await p).kind).toBe('finished');
  });

  it('returns api_error at once on 404', async () => {
    const { client, api } = setup(() => ({ status: 404, json: { error: { code: 'not_found', message: 'Run not found' } } }));
    const out = await waitForRun(client, ID, { timeoutMs: 600_000, signal: new AbortController().signal, poll: POLL });
    expect(out.kind).toBe('api_error');
    expect(api.count(PATH)).toBe(1);
  });

  it.each(['failed', 'cancelled', 'unknown'] as const)('finishes with status %s', async (status) => {
    const { client } = setup(() => run(status));
    const out = await waitForRun(client, ID, { timeoutMs: 600_000, signal: new AbortController().signal, poll: POLL });
    expect(out.kind === 'finished' && out.result.status).toBe(status);
  });

  it('keeps waiting when onProgress throws', async () => {
    const { client } = setup((n) => (n < 2 ? run('running') : run('done')));
    const p = waitForRun(client, ID, {
      timeoutMs: 600_000,
      signal: new AbortController().signal,
      poll: POLL,
      onProgress: () => {
        throw new Error('boom');
      },
    });
    await vi.advanceTimersByTimeAsync(10_000);
    expect((await p).kind).toBe('finished');
  });
});
