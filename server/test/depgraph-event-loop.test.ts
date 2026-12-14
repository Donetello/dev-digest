/**
 * DepCruiseGraph must not hold the event loop: `cruise` is synchronous and takes
 * 33-38 s on strapi/strapi. While it ran on the main thread the API answered no
 * request, SSE streams stalled and the job timeout could not fire.
 * It now runs in a worker thread, and a worker that fails costs only the edges.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DepCruiseGraph } from '../src/adapters/depgraph/index.js';

let root: string | undefined;

afterEach(() => {
  if (root) rmSync(root, { recursive: true, force: true });
  root = undefined;
});

/** Write the files of a small repository; returns their repo-relative paths. */
function writeRepo(files: Record<string, string>): string[] {
  root = mkdtempSync(join(tmpdir(), 'depgraph-event-loop-'));
  for (const [path, source] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), source);
  }
  return Object.keys(files);
}

/** Run `work` and report how long it took and the longest time no timer could run. */
async function watchEventLoop<T>(work: () => Promise<T>) {
  const startedAt = performance.now();
  let last = startedAt;
  let longestBlockMs = 0;
  const tick = () => {
    const now = performance.now();
    longestBlockMs = Math.max(longestBlockMs, now - last);
    last = now;
  };
  const timer = setInterval(tick, 5);
  try {
    const result = await work();
    tick();
    return { result, elapsedMs: last - startedAt, longestBlockMs };
  } finally {
    clearInterval(timer);
  }
}

describe('DepCruiseGraph and the event loop', () => {
  it('keeps the event loop turning while it builds the edges', async () => {
    const FILES = 60;
    const body = Array.from(
      { length: 150 },
      (_, i) => `export function f${i}(a: number): number { return [a, ${i}].map((x) => x * 2)[0]!; }`,
    ).join('\n');
    const files = writeRepo(
      Object.fromEntries(
        Array.from({ length: FILES }, (_, i) => [
          `src/m${i}.ts`,
          `import * as next from './m${(i + 1) % FILES}';\nexport const n = next;\n${body}\n`,
        ]),
      ),
    );

    const { result, elapsedMs, longestBlockMs } = await watchEventLoop(() =>
      new DepCruiseGraph().buildEdges(root!, files),
    );

    expect(result).toHaveLength(FILES);
    // On the main thread one block is nearly the whole run. A share of the run,
    // not a number of ms, so that a slow CI machine does not change the answer.
    expect(longestBlockMs).toBeLessThan(elapsedMs / 2);
  }, 60_000);

  it('gives no edges when the build throws in the worker', async () => {
    const files = writeRepo({
      'tsconfig.json': '{ not json',
      'a.ts': "import './b';\n",
      'b.ts': 'export const b = 1;\n',
    });

    await expect(new DepCruiseGraph().buildEdges(root!, files)).resolves.toEqual([]);
  }, 30_000);

  it.each([
    ['throws while loading', "throw new Error('boom')"],
    ['exits without an answer', 'process.exit(1)'],
  ])('gives no edges when the worker %s', async (_case, code) => {
    const worker = new URL(`data:text/javascript,${encodeURIComponent(code)}`);

    await expect(new DepCruiseGraph(worker).buildEdges('.', ['a.ts'])).resolves.toEqual([]);
  }, 60_000);
});
