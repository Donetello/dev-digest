import { describe, it, expect } from 'vitest';
import { RunBus } from '../src/platform/sse.js';

/**
 * RunBus cancellation contract: `cancelRun` completes the bus right away (so the
 * SSE stream ends even for orphaned runs), but the runner is still in flight and
 * must keep seeing the cancel flag at its next checkpoint.
 */
describe('RunBus', () => {
  it('keeps the cancel flag after complete() so an in-flight runner still stops', () => {
    const bus = new RunBus();
    bus.cancel('r1');
    bus.complete('r1');
    expect(bus.isCancelled('r1')).toBe(true);
    expect(bus.isComplete('r1')).toBe(true);
  });

  it('settle() clears the flag once the runner has returned; the log stays replayable', () => {
    const bus = new RunBus();
    bus.publish('r1', 'info', 'hello');
    bus.cancel('r1');
    bus.complete('r1');
    bus.settle('r1');
    expect(bus.isCancelled('r1')).toBe(false);
    expect(bus.buffer('r1')).toHaveLength(1);
  });

  it('replays buffered events to a late subscriber and fires onDone after complete', async () => {
    const bus = new RunBus();
    bus.publish('r1', 'info', 'one');
    bus.complete('r1');
    const seen: string[] = [];
    bus.subscribe('r1', (e) => seen.push(e.msg));
    const done = new Promise<void>((resolve) => bus.onDone('r1', resolve));
    await done;
    expect(seen).toEqual(['one']);
  });
});
