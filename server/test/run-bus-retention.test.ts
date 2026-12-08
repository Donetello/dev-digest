import { describe, it, expect } from 'vitest';
import { RunBus } from '../src/platform/sse.js';

/**
 * S-04(b): RunBus must not keep every run's event log for the life of the
 * process. Completed runs stay replayable for a bounded time / count only.
 */
describe('RunBus retention', () => {
  it('caps how many completed runs stay in memory (oldest released first)', () => {
    const bus = new RunBus({ maxRetained: 3 });
    for (let i = 0; i < 10; i++) {
      bus.publish(`r${i}`, 'info', `log ${i}`);
      bus.complete(`r${i}`);
    }
    for (let i = 0; i < 7; i++) {
      expect(bus.buffer(`r${i}`)).toEqual([]);
      expect(bus.isComplete(`r${i}`)).toBe(false);
      expect(bus.isTracked(`r${i}`)).toBe(false);
    }
    for (let i = 7; i < 10; i++) {
      expect(bus.buffer(`r${i}`)).toHaveLength(1);
      expect(bus.isComplete(`r${i}`)).toBe(true);
    }
  });

  it('is bounded with default options too', () => {
    const bus = new RunBus();
    for (let i = 0; i < 1000; i++) {
      bus.publish(`r${i}`, 'info', 'x');
      bus.complete(`r${i}`);
    }
    const retained = Array.from({ length: 1000 }, (_, i) => bus.buffer(`r${i}`).length).filter((n) => n > 0);
    expect(retained.length).toBeLessThan(1000);
    expect(bus.buffer('r999')).toHaveLength(1); // the newest is still replayable
  });

  it('releases a completed run once the retention time has passed', () => {
    let now = 0;
    const bus = new RunBus({ retentionMs: 1000, now: () => now });
    bus.publish('old', 'info', 'x');
    bus.complete('old');

    now = 999;
    bus.publish('mid', 'info', 'x');
    bus.complete('mid');
    expect(bus.buffer('old')).toHaveLength(1); // still inside the window

    now = 1500;
    bus.publish('new', 'info', 'x');
    bus.complete('new');
    expect(bus.buffer('old')).toEqual([]);
    expect(bus.isComplete('old')).toBe(false);
    expect(bus.buffer('mid')).toHaveLength(1);
  });

  it('a subscriber that leaves a run nobody published to leaves no state behind', () => {
    const bus = new RunBus();
    const off = bus.subscribe('ghost', () => undefined);
    const offDone = bus.onDone('ghost', () => undefined);
    expect(bus.isTracked('ghost')).toBe(true);
    off();
    offDone();
    expect(bus.isTracked('ghost')).toBe(false);
  });

  it('leaving does not drop a run that has events or other subscribers', () => {
    const bus = new RunBus();
    bus.publish('live', 'info', 'one');
    const seen: string[] = [];
    const offA = bus.subscribe('live', () => undefined);
    bus.subscribe('live', (e) => seen.push(e.msg));
    offA();
    bus.publish('live', 'info', 'two');
    expect(seen).toEqual(['one', 'two']);
    expect(bus.buffer('live')).toHaveLength(2);
  });

  it('a cancelled runner that outlives retention can still publish, and its flag survives', () => {
    let now = 0;
    const bus = new RunBus({ retentionMs: 10, now: () => now });
    bus.publish('slow', 'info', 'start');
    bus.cancel('slow');
    bus.complete('slow'); // cancelRun completes the bus while the runner is in flight
    now = 100;
    bus.complete('other'); // triggers the sweep; 'slow' is released
    expect(bus.buffer('slow')).toEqual([]);
    expect(bus.isCancelled('slow')).toBe(true);
    expect(() => bus.publish('slow', 'error', 'Run cancelled by user')).not.toThrow();
    bus.complete('slow');
    bus.settle('slow');
    expect(bus.isCancelled('slow')).toBe(false);
  });
});
