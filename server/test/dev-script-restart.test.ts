/**
 * Regression: under `pnpm dev` the API restarted in the middle of indexing a
 * large repository, so the index never appeared.
 *
 * Cause: Node's built-in `--watch` restarts on any file event, and on Windows
 * libuv also subscribes to last-access updates. NTFS moves a file's access time
 * when it is read for the first time in about an hour, so merely *reading* a
 * module counted as a change. The indexer imports dependency-cruiser lazily,
 * minutes after startup, and that first read killed the server.
 *
 * Both tests run the real `dev` script against a stand-in entry. On Linux/macOS
 * the first one passes with `node --watch` too; the restart is Windows-only.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SERVER_ROOT = resolve(__dirname, '..');
const ENTRY = 'src/server.ts';
const STARTED = 'DEV_ENTRY_STARTED';
const READ = 'DEV_ENTRY_READ_LAZY_MODULE';
const THREE_HOURS_MS = 3 * 60 * 60 * 1000;

function killTree(child: ChildProcess): void {
  if (child.pid === undefined || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      /* already gone */
    }
  }
}

describe('pnpm dev restarts', () => {
  let dir: string;
  let lazy: string;
  let child: ChildProcess;
  let output: string;

  const starts = () => output.split(STARTED).length - 1;
  const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  const until = async (condition: () => boolean) => {
    const deadline = Date.now() + 15_000;
    while (!condition() && Date.now() < deadline) await sleep(50);
    expect(condition(), `timed out; output:\n${output}`).toBe(true);
  };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'devdigest-dev-restart-'));
    lazy = join(dir, 'lazy.mts');
    const entry = join(dir, 'entry.mts');
    writeFileSync(lazy, 'export const value = 1;\n');
    // A module nobody has read for hours, like dependency-cruiser before the first index.
    utimesSync(lazy, new Date(Date.now() - THREE_HOURS_MS), statSync(lazy).mtime);
    writeFileSync(
      entry,
      [
        `console.log('${STARTED}');`,
        `await new Promise<void>((r) => setTimeout(r, 1000));`,
        `await import('./lazy.mts');`,
        `console.log('${READ}');`,
        `setInterval(() => {}, 1000);`,
      ].join('\n'),
    );

    const pkg = JSON.parse(readFileSync(join(SERVER_ROOT, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    output = '';
    child = spawn(pkg.scripts.dev!.replace(ENTRY, JSON.stringify(entry)), {
      cwd: SERVER_ROOT,
      shell: true,
      detached: process.platform !== 'win32',
      env: {
        ...process.env,
        PATH: `${join(SERVER_ROOT, 'node_modules', '.bin')}${delimiter}${process.env.PATH ?? ''}`,
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    child.stdout?.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.stderr?.on('data', (chunk: Buffer) => (output += chunk.toString()));
  });

  afterEach(() => {
    killTree(child);
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it('keeps running when a module is only read', async () => {
    await until(() => output.includes(READ));
    await sleep(2000); // longer than any debounce plus a restart
    expect(starts(), `the server restarted; output:\n${output}`).toBe(1);
  }, 30_000);

  it('restarts when a source file is edited', async () => {
    await until(() => output.includes(READ));
    writeFileSync(lazy, 'export const value = 22;\n');
    await until(() => starts() === 2);
  }, 40_000);
});
