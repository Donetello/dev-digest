// Tests for the pure parts of run-checks.mjs. Run from the repository root: node --test scripts/run-checks.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { conclude, knownFor, packagesFor, parseArgs, readVitest } from './run-checks.mjs';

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
  assert.deepEqual(packagesFor(['reviewer-core/src/prompt.ts']), ['server', 'reviewer-core']);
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

test('conclusion: a failure outranks a check that did not run; that outranks a pass', () => {
  assert.equal(conclude([{ status: 'PASS' }, { status: 'NOT RUN' }, { status: 'FAIL' }]), 'FAIL');
  assert.equal(conclude([{ status: 'PASS' }, { status: 'NOT RUN' }]), 'INCOMPLETE');
  assert.equal(conclude([{ status: 'PASS' }]), 'PASS');
  assert.equal(conclude([]), 'PASS');
});
