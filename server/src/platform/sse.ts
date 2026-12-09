import { EventEmitter } from 'node:events';
import type { RunEvent, RunEventKind } from '@devdigest/shared';

/**
 * SSE / run-log bus.
 *
 * During a run, events are pushed to an in-memory buffer and emitted live to
 * any SSE subscriber on `/runs/:id/events`. On completion the full log is
 * persisted as ONE document in `run_traces` (done by the service layer, not here).
 *
 * Event shape on the wire (SSE `data`): RunEvent (see @devdigest/shared).
 */

/** Wall-clock time-of-day (HH:MM:SS, local) stamped on each log line. */
function clockTime(): string {
  return new Date().toTimeString().slice(0, 8);
}

export interface RunBusOptions {
  /** How long a completed run stays replayable from memory (default 10 min). */
  retentionMs?: number;
  /** Upper bound on completed runs kept in memory, oldest released first (default 200). */
  maxRetained?: number;
  /** Clock, injectable for tests. */
  now?: () => number;
}

const DEFAULT_RETENTION_MS = 10 * 60_000;
const DEFAULT_MAX_RETAINED = 200;

export class RunBus {
  private emitters = new Map<string, EventEmitter>();
  private buffers = new Map<string, RunEvent[]>();
  private seq = new Map<string, number>();
  /** runId → completion time. Insertion-ordered, oldest completion first. */
  private completed = new Map<string, number>();
  private cancelled = new Set<string>();
  private readonly retentionMs: number;
  private readonly maxRetained: number;
  private readonly now: () => number;

  constructor(opts: RunBusOptions = {}) {
    this.retentionMs = opts.retentionMs ?? DEFAULT_RETENTION_MS;
    this.maxRetained = opts.maxRetained ?? DEFAULT_MAX_RETAINED;
    this.now = opts.now ?? Date.now;
  }

  /** Request cancellation of an in-flight run. The runner checks `isCancelled`
   *  at its next checkpoint (between map-reduce files) and stops. */
  cancel(runId: string): void {
    this.cancelled.add(runId);
  }

  /** Whether cancellation has been requested for a run. */
  isCancelled(runId: string): boolean {
    return this.cancelled.has(runId);
  }

  private emitterFor(runId: string): EventEmitter {
    let e = this.emitters.get(runId);
    if (!e) {
      e = new EventEmitter();
      e.setMaxListeners(50);
      this.emitters.set(runId, e);
    }
    return e;
  }

  private bufferFor(runId: string): RunEvent[] {
    // Preserve any existing buffer (a late subscriber after the run completed
    // must still be able to replay the buffered events).
    let b = this.buffers.get(runId);
    if (!b) {
      b = [];
      this.buffers.set(runId, b);
    }
    return b;
  }

  /** Publish a live event for a run. Returns the constructed RunEvent. */
  publish(runId: string, kind: RunEventKind, msg: string, data?: unknown): RunEvent {
    const e = this.emitterFor(runId);
    const next = (this.seq.get(runId) ?? 0) + 1;
    this.seq.set(runId, next);
    const event: RunEvent = { runId, seq: next, kind, msg, t: clockTime(), data };
    this.bufferFor(runId).push(event);
    e.emit('event', event);
    return event;
  }

  /** Subscribe to live events. Replays any buffered events first. */
  subscribe(runId: string, listener: (e: RunEvent) => void): () => void {
    const e = this.emitterFor(runId);
    for (const buffered of this.buffers.get(runId) ?? []) listener(buffered);
    e.on('event', listener);
    return () => {
      e.off('event', listener);
      this.releaseIfIdle(runId);
    };
  }

  /** The full buffered log for a run (used to persist the trace on completion). */
  buffer(runId: string): RunEvent[] {
    return this.buffers.get(runId) ?? [];
  }

  /**
   * Whether the bus holds anything for this run: events, a completion mark or
   * a waiting subscriber. False for an id it never saw and for a run whose
   * retention has expired — callers then fall back to the database.
   */
  isTracked(runId: string): boolean {
    return this.emitters.has(runId) || this.buffers.has(runId) || this.completed.has(runId);
  }

  /** No runner will poll this run's cancel flag (again): it returned, or there is none. */
  settle(runId: string): void {
    this.cancelled.delete(runId);
  }

  /**
   * Signal completion to SSE subscribers and drop the emitter. The cancel flag
   * is deliberately KEPT: `cancelRun` completes the bus while the runner is
   * still in flight, and the runner must still see the flag at its next
   * checkpoint. The runner's owner clears it with `settle`.
   *
   * The buffer stays for late subscribers, but only within the retention
   * bounds: every completion also releases runs that completed more than
   * `retentionMs` ago or that exceed `maxRetained`. There is no timer — an idle
   * process keeps at most `maxRetained` logs until the next run completes.
   */
  complete(runId: string): void {
    const e = this.emitters.get(runId);
    // Re-insert so a run completed twice (cancel, then the runner's own
    // completion) counts from its latest completion.
    this.completed.delete(runId);
    this.completed.set(runId, this.now());
    e?.emit('done');
    this.emitters.delete(runId);
    this.sweep();
  }

  /** Release completed runs that are past the retention time or over the cap. */
  private sweep(): void {
    const cutoff = this.now() - this.retentionMs;
    for (const [runId, completedAt] of this.completed) {
      if (completedAt > cutoff && this.completed.size <= this.maxRetained) break;
      this.release(runId);
    }
  }

  /**
   * Forget a run's log. The cancel flag is NOT touched (only `settle` clears
   * it): a cancelled runner may still be in flight and must keep seeing it. If
   * that runner publishes afterwards, the log simply starts again and is
   * released after its next `complete`.
   */
  private release(runId: string): void {
    this.completed.delete(runId);
    this.buffers.delete(runId);
    this.seq.delete(runId);
    this.emitters.delete(runId);
  }

  /** Drop the entry a subscriber created for a run that has nothing to keep
   *  (no events, not completed, nobody else listening) — e.g. an unknown id. */
  private releaseIfIdle(runId: string): void {
    if (this.completed.has(runId)) return;
    if ((this.buffers.get(runId)?.length ?? 0) > 0) return;
    const e = this.emitters.get(runId);
    if (e && e.listenerCount('event') + e.listenerCount('done') > 0) return;
    this.release(runId);
  }

  /** Whether a run has already completed (for replay-then-end late subscribers). */
  isComplete(runId: string): boolean {
    return this.completed.has(runId);
  }

  onDone(runId: string, listener: () => void): () => void {
    // A run that already completed fires immediately so late SSE subscribers,
    // after replaying the buffer, end the stream instead of hanging forever.
    if (this.completed.has(runId)) {
      queueMicrotask(listener);
      return () => undefined;
    }
    const e = this.emitterFor(runId);
    e.once('done', listener);
    return () => {
      e.off('done', listener);
      this.releaseIfIdle(runId);
    };
  }
}

export const runBus = new RunBus();
