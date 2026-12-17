/**
 * `pnpm dev`: runs a TypeScript entry through tsx and restarts it when a source file changes.
 *
 *   node scripts/dev-watch.mjs <entry> [extra folder to watch ...]
 *
 * The entry's own folder is always watched. A file event is only a hint: the
 * server restarts when some file's size or modification time really moved.
 *
 * Why not a ready-made watcher:
 *  - `node --watch` restarts on every file event, and on Windows just reading a
 *    file that was not read for about an hour raises one (last-access update).
 *    That killed the indexing of large repositories halfway.
 *    Test: test/dev-script-restart.test.ts
 *  - `tsx watch` reads stdin, which freezes the server on Windows when stdin is
 *    an open pipe. Test: test/dev-script-stdin.test.ts
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readdirSync, statSync, watch } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const DEBOUNCE_MS = 200;

const [entry, ...extraFolders] = process.argv.slice(2);
if (!entry) {
  console.error('Usage: node scripts/dev-watch.mjs <entry> [extra folder to watch ...]');
  process.exit(1);
}
const folders = [dirname(resolve(entry)), ...extraFolders.map((folder) => resolve(folder))];

/** Every watched file with its size and modification time, as one comparable string. */
function snapshot() {
  const lines = [];
  for (const folder of folders) {
    for (const item of readdirSync(folder, { recursive: true, withFileTypes: true })) {
      if (!item.isFile()) continue;
      const file = join(item.parentPath, item.name);
      const stat = statSync(file, { throwIfNoEntry: false }); // may vanish while we walk
      if (stat) lines.push(`${file}|${stat.size}|${stat.mtimeMs}`);
    }
  }
  return lines.sort().join('\n');
}

let child;
function start() {
  child = spawn(process.execPath, ['--import', 'tsx', entry], { stdio: ['ignore', 'inherit', 'inherit'] });
  const started = child;
  started.once('exit', (code) => {
    if (started === child && !restarting) {
      console.log(`[dev] the server exited (code ${code}); waiting for a file change`);
    }
  });
}

const isRunning = () => child.exitCode === null && child.signalCode === null;

async function stop(signal) {
  if (!isRunning()) return;
  const exited = once(child, 'exit');
  child.kill(signal);
  await exited;
}

let restarting = false;
let known = snapshot();
let timer;

function scheduleCheck() {
  clearTimeout(timer);
  timer = setTimeout(restartIfChanged, DEBOUNCE_MS);
}

async function restartIfChanged() {
  if (restarting) return;
  const current = snapshot();
  if (current === known) return;
  known = current;
  restarting = true;
  console.log('[dev] source changed, restarting');
  await stop('SIGTERM');
  start();
  restarting = false;
  scheduleCheck(); // an edit made during the restart was ignored above
}

start();
for (const folder of folders) watch(folder, { recursive: true }, scheduleCheck);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    restarting = true; // no restart and no "exited" message while shutting down
    await stop(signal);
    process.exit(0);
  });
}
