#!/usr/bin/env node
// Runs the checks of the changed packages once and prints one line per check, so that an agent or a person pays for the
// verdict and not for the raw output. The full output of every check is in a log file whose path is printed on failure.
//
//   node scripts/run-checks.mjs                     packages touched by the uncommitted changes
//   node scripts/run-checks.mjs --base <ref>        ... and by the commits since <ref>
//   node scripts/run-checks.mjs --pkg server,mcp    exactly these packages
//   node scripts/run-checks.mjs --it                also the server integration tests (needs Docker, minutes)
//   node scripts/run-checks.mjs --fresh             do not reuse earlier passes
//
// A check that already passed on exactly this working tree is not run again ("cached"). The tree is HEAD + uncommitted
// changes + untracked files, without specs and INSIGHTS.md: ticking a plan does not invalidate a pass.
// Known failures come from known-test-failures.json; every other failing test fails the run.
// Last line and exit code: RESULT: PASS (0) | FAIL (1) | INCOMPLETE (2 - something could not run or the tree changed).
// One run at a time in a working tree: a second one stops at once with INCOMPLETE. Several full test sets side by side used
// up the memory of the machine; for the same reason Vitest gets 3 workers unless VITEST_MAX_FORKS or VITEST_MAX_THREADS is set.
// Writes only under <git-dir>/run-checks/. Tests: node --test scripts/run-checks.test.mjs
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PACKAGES = ['server', 'client', 'reviewer-core', 'mcp', 'e2e', 'agent-runner'];
const NO_TESTS = ['e2e', 'agent-runner']; // typecheck only: e2e `npm test` drives a browser, agent-runner has none
const USAGE = 'usage: node scripts/run-checks.mjs [--base <ref>] [--pkg a,b] [--it] [--fresh]';

// ---------- pure parts ----------
export function parseArgs(argv) {
  const opts = { base: null, pkg: null, it: false, fresh: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--it') opts.it = true;
    else if (a === '--fresh') opts.fresh = true;
    else if (a === '--base' && argv[i + 1] && !argv[i + 1].startsWith('-')) opts.base = argv[(i += 1)];
    else if (a === '--pkg' && argv[i + 1]) {
      opts.pkg = argv[(i += 1)].split(',').filter(Boolean);
      const unknown = opts.pkg.filter((p) => !PACKAGES.includes(p));
      if (unknown.length || !opts.pkg.length) throw new Error(`unknown package: ${unknown.join(', ') || '(none)'}. ${USAGE}`);
    } else throw new Error(`unexpected argument: ${a}. ${USAGE}`);
  }
  return opts;
}

// Documents do not change what a package does: a changed plan or journal selects no package.
const isDoc = (f) => /(^|\/)(INSIGHTS|INSIGHTS-archive|README|CLAUDE)\.md$/.test(f) || /^([\w-]+\/)?(specs|docs)\/.*\.(md|png|mp4)$/.test(f);

export function packagesFor(files) {
  const hit = new Set();
  for (const f of files) {
    if (isDoc(f)) continue;
    const top = f.split('/')[0];
    if (PACKAGES.includes(top)) hit.add(top);
    // server and agent-runner compile its sources
    if (top === 'reviewer-core') hit.add('server').add('agent-runner');
  }
  return PACKAGES.filter((p) => hit.has(p));
}

// Splits the failures of a Vitest JSON report into new and known ones. `dir` is the package folder.
export function readVitest(report, dir, known) {
  const fresh = [];
  let knownHits = 0;
  for (const suite of report.testResults ?? []) {
    const file = path.relative(dir, suite.name).replace(/\\/g, '/');
    const failed = (suite.assertionResults ?? []).filter((a) => a.status === 'failed');
    for (const a of failed) {
      if (known.some((k) => k.file === file && k.test === a.fullName)) knownHits += 1;
      else fresh.push(`${file} > ${a.fullName}: ${firstLine(a.failureMessages?.[0])}`);
    }
    if (suite.status === 'failed' && !failed.length) fresh.push(`${file}: did not load: ${firstLine(suite.message)}`);
  }
  return { fresh, knownHits, passed: report.numPassedTests ?? 0, skipped: report.numPendingTests ?? 0 };
}
// eslint-disable-next-line no-control-regex
const plain = (s) => String(s ?? '').replace(/\u001b\[[0-9;]*m/g, '');
const firstLine = (s) => plain(s).split('\n').find((l) => l.trim())?.trim().slice(0, 200) ?? '(no message)';

export function knownFor(data, pkg, platform) {
  return data.failures.filter((f) => f.package === pkg && f.platform === platform).flatMap((f) => f.tests);
}

export function conclude(results) {
  if (results.some((r) => r.status === 'FAIL')) return 'FAIL';
  return results.some((r) => r.status === 'NOT RUN') ? 'INCOMPLETE' : 'PASS';
}

// Worker limits for Vitest. The minimum goes with the maximum: its default is the CPU count, and min > max is an error.
export function vitestLimits(env) {
  if (env.VITEST_MAX_FORKS || env.VITEST_MAX_THREADS) return {};
  return { VITEST_MIN_FORKS: '1', VITEST_MAX_FORKS: '3', VITEST_MIN_THREADS: '1', VITEST_MAX_THREADS: '3' };
}

// ---------- one run at a time ----------
const LOCK_MAX_AGE = 2 * 60 * 60_000; // older than any real run: the pid of a killed run may belong to another program by now

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

// Takes the lock file and returns null, or returns the run that holds it. The lock of a dead run is taken over.
export function takeLock(file, now = Date.now()) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      writeFileSync(file, JSON.stringify({ pid: process.pid, at: now }), { flag: 'wx' });
      return null;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
    let held = null;
    try { held = JSON.parse(readFileSync(file, 'utf8')); } catch { /* unreadable or gone meanwhile */ }
    if (held && now - held.at < LOCK_MAX_AGE && alive(held.pid)) return held;
    rmSync(file, { force: true });
  }
  return { pid: 'unknown', at: now }; // another run took it between the two attempts
}

// ---------- the working tree ----------
function git(args, allowFail = false) {
  const r = spawnSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: ROOT, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
  if (r.status === 0) return r.stdout;
  if (allowFail) return null;
  throw new Error(`git ${args.join(' ')}: ${String(r.stderr || r.error).trim()}`);
}
const lines = (s) => s.split('\0').filter(Boolean);
const untracked = () => lines(git(['ls-files', '--others', '--exclude-standard', '-z']));

function changedFiles(base) {
  if (!base) return [...lines(git(['diff', '--name-only', '-z', 'HEAD'])), ...untracked()];
  if (!git(['rev-parse', '--verify', '--quiet', `${base}^{commit}`], true)) throw new Error(`base ref not found: ${base}`);
  const from = git(['merge-base', base, 'HEAD']).trim();
  return [...lines(git(['diff', '--name-only', '-z', from])), ...untracked()];
}

function treeHash() {
  const skip = [':(exclude,glob)specs/**', ':(exclude,glob)*/specs/**/*.md', ':(exclude,glob)**/INSIGHTS.md'];
  const h = createHash('sha256').update(git(['rev-parse', 'HEAD^{tree}']));
  h.update(git(['diff', '--binary', '--no-ext-diff', 'HEAD', '--', '.', ...skip]));
  for (const f of lines(git(['ls-files', '--others', '--exclude-standard', '-z', '--', '.', ...skip])).sort()) {
    h.update(`\0${f}\0`);
    try { h.update(readFileSync(path.join(ROOT, f))); } catch { /* gone meanwhile: the path alone counts */ }
  }
  return h.digest('hex').slice(0, 12);
}

// ---------- the checks ----------
const node = (...args) => ({ file: process.execPath, args });
const shell = (command) => ({ command }); // fixed strings only: pnpm and npm are .cmd files on Windows

function plan(packages, files, opts) {
  const list = [];
  const add = (name, dir, run, kind = 'exit') => list.push({ name, dir, run, kind, pkg: dir });
  const any = (re) => files.some((f) => re.test(f));
  const backend = packages.includes('server') || packages.includes('reviewer-core');
  if (packages.includes('server') || packages.includes('client')) add('shared-sync', '', node('scripts/check-shared-sync.mjs'));
  if (backend) add('onion-layers', '', node('.claude/skills/onion-architecture/scripts/check-layers.mjs'));
  if (any(/^\.claude\/hooks\//)) {
    const tests = readdirSync(path.join(ROOT, '.claude/hooks')).filter((f) => f.endsWith('.test.mjs')).map((f) => `.claude/hooks/${f}`);
    add('hooks: tests', '', node('--test', ...tests));
  }
  if (any(/^scripts\/.*\.(mjs|json)$/)) add('scripts: tests', '', node('--test', 'scripts/run-checks.test.mjs'));
  for (const p of packages) {
    const pnpm = p === 'server' || p === 'client';
    add(`${p}: typecheck`, p, shell(pnpm ? 'pnpm typecheck' : 'npm run typecheck'));
    if (pnpm) add(`${p}: lint`, p, shell('pnpm lint'));
    if (p === 'server') add('server: tests', p, shell('pnpm exec vitest run --exclude "**/*.it.test.ts"'), 'vitest');
    else if (p === 'client') add('client: tests', p, shell('pnpm exec vitest run'), 'vitest');
    else if (!NO_TESTS.includes(p)) add(`${p}: tests`, p, shell('npm test --'), 'vitest');
  }
  if (opts.it) add('server: integration tests', 'server', shell('pnpm exec vitest run .it.test --no-file-parallelism'), 'docker');
  return list;
}

function runCheck(check, stateDir, known) {
  const cwd = path.join(ROOT, check.dir);
  const slug = check.name.replace(/[^\w]+/g, '-');
  const log = path.join(stateDir, `${slug}.log`);
  if (check.pkg && !existsSync(path.join(cwd, 'node_modules'))) return { status: 'NOT RUN', detail: [`${check.pkg}/node_modules is missing`] };
  if (check.kind === 'docker' && spawnSync('docker', ['info'], { stdio: 'ignore', timeout: 30_000 }).status !== 0) {
    return { status: 'NOT RUN', detail: ['Docker is not available'] };
  }
  const report = path.join(stateDir, `${slug}.json`);
  rmSync(report, { force: true });
  const vitest = check.kind !== 'exit';
  const options = {
    cwd, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 20 * 60_000,
    env: { ...process.env, ...vitestLimits(process.env), NO_COLOR: '1', ...(check.kind === 'docker' ? { REQUIRE_DOCKER: '1' } : {}) },
  };
  const r = check.run.command
    ? spawnSync(vitest ? `${check.run.command} --reporter=json --outputFile="${report}"` : check.run.command, { ...options, shell: true })
    : spawnSync(check.run.file, check.run.args, options);
  const output = plain(`${r.stdout ?? ''}${r.stderr ?? ''}`);
  writeFileSync(log, `${output}${r.error ? `\n${r.error}` : ''}`);
  const tail = () => output.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim()).slice(-12);
  if (!vitest) return r.status === 0 ? { status: 'PASS', detail: [] } : { status: 'FAIL', detail: tail(), log };
  if (!existsSync(report)) return { status: 'FAIL', detail: ['no test report was written', ...tail()], log };
  const t = readVitest(JSON.parse(readFileSync(report, 'utf8')), cwd, known(check.pkg));
  const note = `${t.passed} passed${t.knownHits ? `, ${t.knownHits} known failures` : ''}${t.skipped ? `, ${t.skipped} skipped` : ''}`;
  if (t.fresh.length) return { status: 'FAIL', note, detail: t.fresh.slice(0, 15), more: Math.max(0, t.fresh.length - 15), log: report };
  if (r.status !== 0 && !t.knownHits) return { status: 'FAIL', note, detail: ['exit code is not 0 although no test failed', ...tail()], log };
  if (check.kind === 'docker' && t.skipped) return { status: 'NOT RUN', note, detail: ['integration tests were skipped'], log: report };
  return { status: 'PASS', note, detail: [] };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const stateDir = path.join(git(['rev-parse', '--absolute-git-dir']).trim(), 'run-checks');
  mkdirSync(stateDir, { recursive: true });
  const lock = path.join(stateDir, 'lock');
  const held = takeLock(lock);
  if (held) {
    console.log(`RESULT: INCOMPLETE - another run is going on (pid ${held.pid}, since ${new Date(held.at).toISOString()}); wait for it, nothing was checked`);
    return 2;
  }
  try { return runAll(opts, stateDir); } finally { rmSync(lock, { force: true }); }
}

function runAll(opts, stateDir) {
  const files = changedFiles(opts.base);
  const packages = opts.pkg ?? packagesFor(files);
  const checks = plan(packages, files, opts);
  const cacheFile = path.join(stateDir, 'passed.json');
  const tree = treeHash();
  let cache = {};
  try { cache = JSON.parse(readFileSync(cacheFile, 'utf8')); } catch { /* first run */ }
  const passed = cache.tree === tree && !opts.fresh ? cache.passed : {};
  const data = JSON.parse(readFileSync(path.join(ROOT, 'scripts/known-test-failures.json'), 'utf8'));
  const known = (pkg) => knownFor(data, pkg, process.platform);

  console.log(`tree ${tree} | packages: ${packages.join(', ') || 'none'}${opts.base ? ` | base ${opts.base}` : ''}`);
  const results = [];
  for (const check of checks) {
    const hit = passed[check.name];
    const started = Date.now();
    const r = hit ? { status: 'PASS', note: hit.note, detail: [] } : runCheck(check, stateDir, known);
    results.push(r);
    const took = hit ? `cached, ran ${hit.at}` : `${Math.round((Date.now() - started) / 1000)}s`;
    console.log(`${r.status.padEnd(7)} ${check.name} (${[r.note, took].filter(Boolean).join('; ')})`);
    for (const d of r.detail) console.log(`        ${d}`);
    if (r.more) console.log(`        ... and ${r.more} more`);
    if (r.log) console.log(`        log: ${r.log}`);
    if (r.status === 'PASS' && !hit) passed[check.name] = { note: r.note, at: new Date().toISOString() };
  }
  const stable = treeHash() === tree;
  if (stable) writeFileSync(cacheFile, JSON.stringify({ tree, passed }, null, 2));
  else results.push({ status: 'NOT RUN' });
  const result = conclude(results);
  console.log(`RESULT: ${result}${stable ? '' : ' - files changed while the checks ran, run again'}${checks.length ? '' : ' - no package changed, nothing to run'}`);
  return { PASS: 0, FAIL: 1, INCOMPLETE: 2 }[result];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.exitCode = main(); } catch (e) { console.error(`run-checks: ${e.message}`); process.exitCode = 2; }
}
