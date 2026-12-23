// Tests for the pure parts of run-checks.mjs. Run from the repository root: node --test scripts/run-checks.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { conclude, knownFor, packagesFor, parseArgs, readVitest, takeLock, vitestLimits } from './run-checks.mjs';

const DIR = path.resolve('server');
const suite = (file, status, assertionResults, message = '') => ({ name: path.join(DIR, file), status, message, assertionResults });
const failed = (fullName, msg = 'AssertionError: expected 1 to be 2\n  at x') => ({ status: 'failed', fullName, failureMessages: [msg] });
const KNOWN = [{ file: 'test/a.test.ts', test: 'a known one' }];

test('arguments: defaults, all flags, and what is refused', () => {
  assert.deepEqual(parseArgs([]), { base: null, pkg: null, it: false, fresh: false });
  assert.deepEqual(parseArgs(['--pkg', 'server,mcp', '--it', '--fresh', '--base', 'origin/main']), {
    base: 'origin/main', pkg: ['server', 'mcp'], it: true, fresh: true,
  });
  assert.throws(() => parseArgs(['--pkg', 'server,nope']), /unknown package: nope/);
  assert.throws(() => parseArgs(['--pkg']), /unexpected argument/);
  assert.throws(() => parseArgs(['--base', '--it']), /unexpected argument/);
  assert.throws(() => parseArgs(['--update-baseline']), /unexpected argument/);
});

test('packages: a reviewer-core change also selects server; documents select nothing', () => {
  assert.deepEqual(packagesFor(['reviewer-core/src/prompt.ts']), ['server', 'reviewer-core', 'agent-runner']);
  assert.deepEqual(packagesFor(['client/src/a.tsx', 'server/src/b.ts', 'client/messages/en/x.json']), ['server', 'client']);
  assert.deepEqual(packagesFor(['specs/x/plan.md', 'server/INSIGHTS.md', 'mcp/specs/x/spec.md', 'README.md', '.claude/agents/a.md']), []);
  assert.deepEqual(packagesFor(['e2e/specs/01-app-boot.flow.json']), ['e2e']);
});

test('vitest report: a known failure is counted, not reported', () => {
  const r = readVitest({ numPassedTests: 5, testResults: [suite('test/a.test.ts', 'failed', [failed('a known one')])] }, DIR, KNOWN);
  assert.deepEqual(r, { fresh: [], knownHits: 1, passed: 5, skipped: 0 });
});

test('vitest report: a new failure in a file with known ones is still new', () => {
  const r = readVitest({ testResults: [suite('test/a.test.ts', 'failed', [failed('a known one'), failed('a new one')])] }, DIR, KNOWN);
  assert.equal(r.knownHits, 1);
  assert.deepEqual(r.fresh, ['test/a.test.ts > a new one: AssertionError: expected 1 to be 2']);
});

test('vitest report: the same test name in another file is not known', () => {
  const r = readVitest({ testResults: [suite('test/b.test.ts', 'failed', [failed('a known one')])] }, DIR, KNOWN);
  assert.equal(r.fresh.length, 1);
});

test('vitest report: a file that does not load is a failure even without assertions', () => {
  const r = readVitest({ testResults: [suite('test/a.test.ts', 'failed', [], 'Cannot find module x')] }, DIR, KNOWN);
  assert.deepEqual(r.fresh, ['test/a.test.ts: did not load: Cannot find module x']);
});

test('known failures belong to one package and one platform', () => {
  const data = { failures: [{ package: 'server', platform: 'win32', tests: KNOWN }] };
  assert.deepEqual(knownFor(data, 'server', 'win32'), KNOWN);
  assert.deepEqual(knownFor(data, 'server', 'linux'), []);
  assert.deepEqual(knownFor(data, 'client', 'win32'), []);
});

test('vitest workers: limited by default, left alone when the caller sets a maximum', () => {
  assert.deepEqual(vitestLimits({}), { VITEST_MIN_FORKS: '1', VITEST_MAX_FORKS: '3', VITEST_MIN_THREADS: '1', VITEST_MAX_THREADS: '3' });
  assert.deepEqual(vitestLimits({ VITEST_MAX_FORKS: '6' }), {});
  assert.deepEqual(vitestLimits({ VITEST_MAX_THREADS: '6' }), {});
});

test('lock: a live run is reported; a dead, too old or unreadable one is taken over', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'run-checks-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'lock');
  const now = 1_800_000_000_000;
  const owner = () => JSON.parse(readFileSync(file, 'utf8'));

  assert.equal(takeLock(file, now), null);
  assert.deepEqual(owner(), { pid: process.pid, at: now });
  assert.deepEqual(takeLock(file, now + 60_000), { pid: process.pid, at: now });
  assert.equal(takeLock(file, now + 3 * 60 * 60_000), null);

  const dead = spawnSync(process.execPath, ['-e', '']).pid;
  writeFileSync(file, JSON.stringify({ pid: dead, at: now }));
  assert.equal(takeLock(file, now), null);
  assert.equal(owner().pid, process.pid);

  writeFileSync(file, '{');
  assert.equal(takeLock(file, now), null);
  assert.ok(existsSync(file));
});

test('conclusion: a failure outranks a check that did not run; that outranks a pass', () => {
  assert.equal(conclude([{ status: 'PASS' }, { status: 'NOT RUN' }, { status: 'FAIL' }]), 'FAIL');
  assert.equal(conclude([{ status: 'PASS' }, { status: 'NOT RUN' }]), 'INCOMPLETE');
  assert.equal(conclude([{ status: 'PASS' }]), 'PASS');
  assert.equal(conclude([]), 'PASS');
});
