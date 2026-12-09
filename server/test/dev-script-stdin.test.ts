/**
 * Regression: the API froze for good after `POST /repos/:id/resync` when
 * `pnpm dev` ran with stdin as an open pipe (the desktop app's preview, a
 * `cmd | pnpm dev`, any supervisor that keeps stdin open).
 *
 * Cause: `tsx watch` reads its own stdin (press Return to restart) and the
 * server child inherits the same pipe. On Windows a pending synchronous read
 * on that pipe blocks the child the moment it initialises `process.stdin`.
 * Nothing in the API reads stdin, but the first ESM `import … from
 * 'node:process'` builds that module's facade by reading every getter on
 * `process`, `stdin` included. dependency-cruiser does exactly that
 * (`extract/gather-initial-sources.mjs`) when the indexer first builds the
 * import graph, so the main thread blocked in a native call: no CPU, no
 * requests served.
 *
 * The test runs the real `dev` script against a stand-in entry that makes the
 * same import after startup, with stdin left open, and expects it to finish.
 * On Linux/macOS the old script passes too; the hang is Windows-only.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const SERVER_ROOT = resolve(__dirname, '..');
const ENTRY = 'src/server.ts';
const MARKER = 'DEV_ENTRY_IMPORTED_NODE_PROCESS';

function devScript(): string {
  const pkg = JSON.parse(readFileSync(join(SERVER_ROOT, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>;
  };
  return pkg.scripts.dev!;
}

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

describe('pnpm dev with stdin left open', () => {
  let child: ChildProcess | undefined;
  let dir: string | undefined;

  afterEach(() => {
    if (child) killTree(child);
    if (dir) rmSync(dir, { recursive: true, force: true });
    child = undefined;
    dir = undefined;
  });

  it('runs the server entry under the dev script', () => {
    expect(devScript()).toContain(ENTRY);
  });

  it('lets the server import node:process after startup', async () => {
    dir = mkdtempSync(join(tmpdir(), 'devdigest-dev-stdin-'));
    const entry = join(dir, 'entry.mts');
    // Wait first: the watcher starts reading stdin right after it spawns the
    // child, and the indexer's import happens long after startup.
    writeFileSync(
      entry,
      [
        `await new Promise<void>((r) => setTimeout(r, 500));`,
        `await import('node:process');`,
        `console.log('${MARKER}');`,
        `process.exit(0);`,
      ].join('\n'),
    );
    const command = devScript().replace(ENTRY, JSON.stringify(entry));

    const started = spawn(command, {
      cwd: SERVER_ROOT,
      shell: true,
      detached: process.platform !== 'win32',
      env: {
        ...process.env,
        PATH: `${join(SERVER_ROOT, 'node_modules', '.bin')}${delimiter}${process.env.PATH ?? ''}`,
      },
      // stdin stays an open pipe for the whole test, like under a supervisor.
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    child = started;

    let output = '';
    const sawMarker = await new Promise<boolean>((done) => {
      const timer = setTimeout(() => done(false), 20_000);
      const onData = (chunk: Buffer) => {
        output += chunk.toString();
        if (output.includes(MARKER)) {
          clearTimeout(timer);
          done(true);
        }
      };
      started.stdout?.on('data', onData);
      started.stderr?.on('data', onData);
      started.on('exit', () => {
        clearTimeout(timer);
        done(output.includes(MARKER));
      });
    });

    expect(sawMarker, `dev script never got past import('node:process'); output:\n${output}`).toBe(true);
  }, 30_000);
});
