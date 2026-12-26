/**
 * The parallel run of a multi-agent review: one shared preparation, then every agent at once, a
 * deadline for the whole run, and the closing of a run by Stop or by the deadline. It knows no rows
 * and no container; the agents' work comes from the source. Open runs live in memory only: a run
 * left behind by a dead process is reaped on the next start.
 */
import type { RunEventKind } from '@devdigest/shared';
import type { PinoLike } from '../../platform/run-logger.js';
import type { MultiRunDeps, MultiRunTarget, OpenedReview, RunPhase } from './ports.js';

const TIMEOUT_ERROR = 'Timed out after 10 minutes';
const STOPPED_ERROR = 'Cancelled by user';

/** One start: its runs that are still open. */
interface Batch {
  review: OpenedReview;
  open: Set<string>;
  onFinished: () => void;
  log: PinoLike | undefined;
  timer?: ReturnType<typeof setTimeout>;
}

interface OpenRun {
  batch: Batch;
  index: number;
  phase: RunPhase;
  /** When its own runner started; null while it has none. */
  startedAt: number | null;
  closing?: Promise<void>;
}

interface Closing {
  status: 'failed' | 'cancelled';
  error: string;
  kind: RunEventKind;
}

export class MultiRunCoordinator {
  private runs = new Map<string, OpenRun>();

  constructor(private deps: MultiRunDeps) {}

  async open(workspaceId: string, prId: string, agentIds: string[]): Promise<MultiRunTarget | undefined> {
    const review = await this.deps.source.openMulti(workspaceId, prId, agentIds);
    if (!review) return undefined;
    return {
      headSha: review.headSha,
      hasDiff: review.hasDiff,
      agents: review.agents,
      start: (run, onFinished, log) => this.start(review, run, onFinished, log),
    };
  }

  /** Null: not an open run of a multi-agent run of this process. */
  phase(runId: string): RunPhase | null {
    return this.runs.get(runId)?.phase ?? null;
  }

  /** Closes one open run as cancelled. False: not an open run of a multi-agent run. */
  async stop(runId: string): Promise<boolean> {
    const run = this.runs.get(runId);
    if (!run) return false;
    await this.close(runId, run, { status: 'cancelled', error: STOPPED_ERROR, kind: 'info' });
    return true;
  }

  private start(
    review: OpenedReview,
    { startedAt, runIds }: { startedAt: Date; runIds: string[] },
    onFinished: () => void,
    log?: PinoLike,
  ): void {
    const batch: Batch = { review, open: new Set(runIds), onFinished, log };
    runIds.forEach((runId, index) => {
      this.runs.set(runId, { batch, index, phase: 'preparing', startedAt: null });
    });
    const left = Math.max(0, startedAt.getTime() + this.deps.deadlineMs - Date.now());
    batch.timer = setTimeout(() => {
      void this.closeAll(runIds, { status: 'failed', error: TIMEOUT_ERROR, kind: 'error' });
    }, left);
    batch.timer.unref?.();
    void this.execute(batch, runIds);
  }

  private async execute(batch: Batch, runIds: string[]): Promise<void> {
    let runAgent: (index: number) => Promise<void>;
    try {
      runAgent = await batch.review.prepare(runIds, batch.log);
    } catch (err) {
      await this.closeAll(runIds, { status: 'failed', error: (err as Error).message, kind: 'error' });
      return;
    }
    // Every agent that is still open starts now, without waiting for one another.
    for (const [index, runId] of runIds.entries()) {
      const run = this.runs.get(runId);
      if (!run || run.closing) continue;
      run.phase = 'reviewing';
      run.startedAt = Date.now();
      void this.runOne(batch, runId, () => runAgent(index));
    }
  }

  private async runOne(batch: Batch, runId: string, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch {
      // The runner stores its own failure; nothing is left to write here.
      batch.log?.warn({ runId }, 'review: multi-agent runner ended with an error');
    } finally {
      this.deps.runBus.settle(runId);
      this.drop(runId);
    }
  }

  private async closeAll(runIds: string[], closing: Closing): Promise<void> {
    await Promise.all(
      runIds.map(async (runId) => {
        const run = this.runs.get(runId);
        if (!run) return;
        await this.close(runId, run, closing).catch(() => {
          run.batch.log?.warn({ runId }, 'review: could not close a multi-agent run');
        });
      }),
    );
  }

  private close(runId: string, run: OpenRun, closing: Closing): Promise<void> {
    run.closing ??= this.closeNow(runId, run, closing).finally(() => {
      run.closing = undefined;
    });
    return run.closing;
  }

  private async closeNow(runId: string, run: OpenRun, { status, error, kind }: Closing): Promise<void> {
    const hasRunner = run.startedAt !== null;
    const durationMs = run.startedAt === null ? null : Date.now() - run.startedAt;
    this.deps.runBus.publish(runId, kind, error);
    let written = false;
    try {
      written = await this.deps.runs.closeAgentRun(
        runId,
        { status, error, durationMs },
        run.batch.review.closedTrace(run.index, runId, durationMs ?? 0),
      );
    } catch (err) {
      // A run without a runner has nobody else to end it.
      if (!hasRunner) this.release(runId, hasRunner);
      throw err;
    }
    // The runner was first: leave the run to it.
    if (!written && hasRunner) return;
    this.release(runId, hasRunner);
  }

  /**
   * The cancel flag is set only AFTER the end of the run is written: set first, it would let the
   * runner write `cancelled` over a timeout.
   */
  private release(runId: string, hasRunner: boolean): void {
    this.deps.runBus.cancel(runId);
    this.deps.runBus.complete(runId);
    // No runner will ever read the flag.
    if (!hasRunner || !this.runs.has(runId)) this.deps.runBus.settle(runId);
    this.drop(runId);
  }

  private drop(runId: string): void {
    const run = this.runs.get(runId);
    if (!run) return;
    this.runs.delete(runId);
    const { batch } = run;
    batch.open.delete(runId);
    if (batch.open.size > 0) return;
    // The set only empties once, so this is the one end of the batch.
    clearTimeout(batch.timer);
    try {
      batch.onFinished();
    } catch {
      batch.log?.warn({ runIds: [runId] }, 'review: the end of a multi-agent run could not be reported');
    }
  }
}
