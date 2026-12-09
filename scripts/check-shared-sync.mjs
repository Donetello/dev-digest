#!/usr/bin/env node
// Guard for the two physical copies of the Zod contracts:
//   server/src/vendor/shared   and   client/src/vendor/shared
//
// They are supposed to be identical. A few files had already diverged when this
// check was introduced; those are frozen in shared-sync-baseline.json (a hash
// of each side). The check fails when
//   - a file outside the baseline differs or exists on one side only, or
//   - a baselined file changed on either side (edit BOTH copies, then run
//     `node scripts/check-shared-sync.mjs --update-baseline` and review the diff).
// A baselined file that became identical is dropped from the baseline on update.
//
// Line endings are ignored (CRLF checkouts on Windows).
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SIDES = { server: 'server/src/vendor/shared', client: 'client/src/vendor/shared' };
const BASELINE = path.join(root, 'scripts/shared-sync-baseline.json');

function listFiles(dir, prefix = '') {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? listFiles(path.join(dir, e.name), `${prefix}${e.name}/`)
      : [`${prefix}${e.name}`],
  );
}
function hash(side, file) {
  const full = path.join(root, SIDES[side], file);
  if (!existsSync(full)) return null;
  const text = readFileSync(full, 'utf8').replace(/\r\n/g, '\n');
  return createHash('sha256').update(text).digest('hex').slice(0, 16);
}

const files = [...new Set(Object.values(SIDES).flatMap((d) => listFiles(path.join(root, d))))].sort();
const diverged = {};
for (const file of files) {
  const server = hash('server', file);
  const client = hash('client', file);
  if (server !== client) diverged[file] = { server, client };
}

if (process.argv.includes('--update-baseline')) {
  writeFileSync(BASELINE, `${JSON.stringify(diverged, null, 2)}\n`);
  console.log(`baseline written: ${Object.keys(diverged).length} diverged file(s)`);
  process.exit(0);
}

const baseline = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : {};
const problems = [];
for (const [file, now] of Object.entries(diverged)) {
  const was = baseline[file];
  if (!was) {
    problems.push(
      now.server === null || now.client === null
        ? `${file}: exists only in ${now.server === null ? 'client' : 'server'}`
        : `${file}: the two copies differ`,
    );
  } else if (was.server !== now.server || was.client !== now.client) {
    problems.push(`${file}: a known-diverged file changed — apply the change to BOTH copies, then --update-baseline`);
  }
}
const healed = Object.keys(baseline).filter((f) => !diverged[f]);

if (healed.length) console.log(`now identical (run --update-baseline to drop): ${healed.join(', ')}`);
if (problems.length) {
  console.error('vendor/shared copies are out of sync:\n' + problems.map((p) => `  - ${p}`).join('\n'));
  console.error('\nEdit server/src/vendor/shared and client/src/vendor/shared together.');
  process.exit(1);
}
console.log(`vendor/shared in sync (${files.length} files, ${Object.keys(diverged).length} known-diverged in baseline)`);
