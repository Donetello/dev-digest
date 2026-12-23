import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { RunTrace } from '@devdigest/shared';
import { MultiRunCoordinator } from '../src/modules/reviews/multi-run.js';
import type { MultiRunDeps, OpenedReview } from '../src/modules/reviews/ports.js';
import { RunBus } from '../src/platform/sse.js';

/**
 * The parallel run of a multi-agent review with a fake source of work and fake timers: no database,
 * no model.
 */
const DEADLINE = 600_000;
const RUNS = ['r1', 'r2', 'r3'];

function deferred() {
  let resolve!: () => void;
  let reject!: (err: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function harness(opts: { written?: boolean } = {}) {
  const preparation = deferred();
  const runners = RUNS.map(() => deferred());
  const started: number[] = [];
  const trace = (durationMs: number, runId: string) =>
    ({
      stats: { duration_ms: durationMs },
      log: bus.buffer(runId).map((e) => ({ t: e.t, kind: e.kind, msg: e.msg })),
    }) as unknown as RunTrace;
  const bus = new RunBus();
  const review: OpenedReview = {
    headSha: 'abc',
    hasDiff: true,
    agents: RUNS.map((id) => ({ id, name: id, provider: 'openai', model: 'm' })),
    async prepare() {
      await preparation.promise;
      return async (index) => {
        started.push(index);
        await runners[index]!.promise;
      };
    },
    closedTrace: (_index, runId, durationMs) => trace(durationMs, runId),
  };
  const closeAgentRun = vi.fn<MultiRunDeps['runs']['closeAgentRun']>(async () => opts.written ?? true);
  const coordinator = new MultiRunCoordinator({
    source: { openMulti: async () => review },
    runs: { closeAgentRun },
    runBus: bus,
    deadlineMs: DEADLINE,
  });
  const onFinished = vi.fn();
  const target = (await coordinator.open('ws', 'pr', RUNS))!;
  target.start({ startedAt: new Date(), runIds: RUNS }, onFinished);

  return {
    coordinator,
    bus,
    preparation,
    runners,
    started,
    closeAgentRun,
    onFinished,
    /** What `closeAgentRun` got for one run. */
    closed: (runId: string) => closeAgentRun.mock.calls.filter((c) => c[0] === runId),
  };
}

const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

describe('multi-agent run coordinator', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts all agents at the same time, only after the preparation', async () => {
    const h = await harness();
    await tick(1000);
    expect(h.started).toEqual([]);
    expect(h.coordinator.phase('r1')).toBe('preparing');

    h.preparation.resolve();
    await tick();
    expect(h.started).toEqual([0, 1, 2]);
    expect(h.coordinator.phase('r1')).toBe('reviewing');

    h.runners.forEach((r) => r.resolve());
    await tick();
    expect(h.coordinator.phase('r1')).toBeNull();
    expect(h.onFinished).toHaveBeenCalledTimes(1);
    expect(h.closeAgentRun).not.toHaveBeenCalled();
    await tick(DEADLINE * 2);
    expect(h.onFinished).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a rejected agent leaves the others running', async () => {
    const h = await harness();
    h.preparation.resolve();
    await tick();
    h.runners[1]!.reject(new Error('boom'));
    await tick();
    expect(h.coordinator.phase('r1')).toBe('reviewing');
    expect(h.coordinator.phase('r2')).toBeNull();
    expect(h.onFinished).not.toHaveBeenCalled();

    h.runners[0]!.resolve();
    h.runners[2]!.resolve();
    await tick();
    expect(h.onFinished).toHaveBeenCalledTimes(1);
    expect(h.closeAgentRun).not.toHaveBeenCalled();
  });

  it('an agent stopped during the preparation never starts', async () => {
    const h = await harness();
    expect(await h.coordinator.stop('r2')).toBe(true);
    expect(h.closed('r2')).toHaveLength(1);
    expect(h.closed('r2')[0]![1]).toEqual({ status: 'cancelled', error: 'Cancelled by user', durationMs: null });
    expect(h.bus.isComplete('r2')).toBe(true);

    h.preparation.resolve();
    await tick();
    expect(h.started).toEqual([0, 2]);
    h.runners[0]!.resolve();
    h.runners[2]!.resolve();
    await tick();
    expect(h.onFinished).toHaveBeenCalledTimes(1);
  });

  it('an agent stopped during the review is closed at once, with the reason in its log', async () => {
    const h = await harness();
    h.preparation.resolve();
    await tick();
    await tick(5000);

    expect(await h.coordinator.stop('r1')).toBe(true);
    const [call] = h.closed('r1');
    expect(h.closed('r1')).toHaveLength(1);
    expect(call![1]).toEqual({ status: 'cancelled', error: 'Cancelled by user', durationMs: 5000 });
    expect(call![2].log).toEqual([expect.objectContaining({ kind: 'info', msg: 'Cancelled by user' })]);
    // The runner is still in flight and must see the flag.
    expect(h.bus.isCancelled('r1')).toBe(true);
    expect(h.bus.isComplete('r1')).toBe(true);
    expect(h.coordinator.phase('r1')).toBeNull();
    expect(await h.coordinator.stop('r1')).toBe(false);

    h.runners[0]!.resolve();
    await tick();
    expect(h.bus.isCancelled('r1')).toBe(false);
    expect(h.closeAgentRun).toHaveBeenCalledTimes(1);
  });

  it('two Stops at once close the run once', async () => {
    const h = await harness();
    await Promise.all([h.coordinator.stop('r1'), h.coordinator.stop('r1')]);
    expect(h.closed('r1')).toHaveLength(1);
  });

  it('10 minutes after the start, preparation included, only the open runs fail', async () => {
    const h = await harness();
    await tick(60_000);
    h.preparation.resolve();
    await tick();
    h.runners[0]!.resolve();
    h.runners[2]!.resolve();
    await tick(DEADLINE - 60_000 - 1);
    expect(h.closeAgentRun).not.toHaveBeenCalled();

    await tick(1);
    expect(h.closeAgentRun).toHaveBeenCalledTimes(1);
    const [call] = h.closed('r2');
    expect(call![1]).toEqual({ status: 'failed', error: 'Timed out after 10 minutes', durationMs: DEADLINE - 60_000 });
    expect(call![2].log).toEqual([expect.objectContaining({ kind: 'error', msg: 'Timed out after 10 minutes' })]);
    // The last runner never returns.
    expect(h.onFinished).toHaveBeenCalledTimes(1);
  });

  it('a preparation that never ends: all runs fail at the deadline', async () => {
    const h = await harness();
    await tick(DEADLINE);
    expect(h.closeAgentRun).toHaveBeenCalledTimes(3);
    for (const call of h.closeAgentRun.mock.calls) {
      expect(call[1]).toEqual({ status: 'failed', error: 'Timed out after 10 minutes', durationMs: null });
    }
    expect(h.onFinished).toHaveBeenCalledTimes(1);
    expect(RUNS.some((id) => h.bus.isCancelled(id))).toBe(false);
  });

  it('a preparation that ends after the closing starts nobody', async () => {
    const h = await harness();
    await tick(DEADLINE);
    h.preparation.resolve();
    await tick();
    expect(h.started).toEqual([]);
    expect(h.onFinished).toHaveBeenCalledTimes(1);
  });

  it('a failed preparation fails every run with its reason', async () => {
    const h = await harness();
    h.preparation.reject(new Error('Failed to load PR diff: no clone'));
    await tick();
    expect(h.closeAgentRun.mock.calls.map((c) => [c[0], c[1].status, c[1].error])).toEqual(
      RUNS.map((id) => [id, 'failed', 'Failed to load PR diff: no clone']),
    );
    expect(h.onFinished).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('leaves a run to its runner when the runner was first', async () => {
    const h = await harness({ written: false });
    h.preparation.resolve();
    await tick();
    expect(await h.coordinator.stop('r1')).toBe(true);
    expect(h.bus.isCancelled('r1')).toBe(false);
    expect(h.bus.isComplete('r1')).toBe(false);
    expect(h.coordinator.phase('r1')).toBe('reviewing');

    h.runners.forEach((r) => r.resolve());
    await tick();
    expect(h.onFinished).toHaveBeenCalledTimes(1);
  });

  it('knows nothing about a run it did not start', async () => {
    const h = await harness();
    expect(await h.coordinator.stop('other')).toBe(false);
    expect(h.coordinator.phase('other')).toBeNull();
  });
});
