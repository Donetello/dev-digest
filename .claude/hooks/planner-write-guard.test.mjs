// Tests for planner-write-guard.mjs. Run from the repository root: node --test .claude/hooks/planner-write-guard.test.mjs
// The hook is started as a child process and gets the hook input on stdin, exactly as Claude Code calls it.
// Every case sends non-empty JSON: the hook fails open on empty or broken input, so a broken harness would
// otherwise report false passes. That fail-open behaviour has its own tests at the end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const GUARD = join(HERE, 'planner-write-guard.mjs');
const AGENT = 'implementation-planner';
const AGENT_FILE = join(HERE, '..', 'agents', `${AGENT}.md`);

function runRaw(stdin) {
  const r = spawnSync(process.execPath, [GUARD], { input: stdin, encoding: 'utf8', cwd: ROOT });
  return { status: r.status, stderr: r.stderr || '' };
}
function run(input) {
  const stdin = JSON.stringify(input);
  assert.ok(stdin.length > 2, 'the test must send non-empty JSON');
  return runRaw(stdin);
}
const bash = (command, extra = {}) => run({ tool_name: 'Bash', tool_input: { command }, ...extra });
const file = (tool, filePath, extra = {}) => run({ tool_name: tool, tool_input: { file_path: filePath }, ...extra });

function expectAllowed(r, label) {
  assert.equal(r.status, 0, `${label}: expected exit 0, got ${r.status}. stderr: ${r.stderr}`);
  assert.equal(r.stderr, '', `${label}: an allowed call must not print to stderr`);
}
function expectBlocked(r, label) {
  assert.equal(r.status, 2, `${label}: expected exit 2, got ${r.status}`);
  assert.match(r.stderr, /\[implementation-planner guard\]/, `${label}: a blocked call must explain itself on stderr`);
}

// ---------- Bash: the bypass this file was written for ----------
const BYPASS = [
  './scripts/e2e.sh',
  './scripts/dev.sh',
  './scripts/dev.sh --db-only',
  'scripts/e2e.sh',
  './node_modules/.bin/vitest run',
  'some-unlisted-tool --flag',
  'ls; ./scripts/e2e.sh',
  'ls && ./scripts/dev.sh',
  'git status || ./scripts/dev.sh',
  'ls | xargs ./scripts/dev.sh',
  'ls $(./scripts/e2e.sh)',
  'ls `./scripts/e2e.sh`',
  'ls "$(./scripts/e2e.sh)"',
  // a command name hidden behind quoting, an escape, a variable or a path
  '"rm" ls',
  "'rm' -rf x",
  'r\\m x',
  "$'rm' x",
  '$CMD x',
  './ls',
  'some/dir/cat README.md',
  'ls "$(rm "x" f)"',
];

// ---------- Bash: everything that was blocked before stays blocked ----------
const STILL_BLOCKED = [
  'rm -rf x',
  'mkdir specs/y',
  'cp a b',
  'touch x',
  'bash scripts/e2e.sh',
  'sh -c "ls"',
  'cat x | sh',
  'npx vitest run',
  'curl http://example.com',
  'docker compose up -d',
  'docker info',
  'python -c "print(1)"',
  'echo x > out.txt',
  'ls >> out.txt',
  'ls > /dev/nullx',
  'find . -name x -delete',
  'find . -name x -exec cat {} +',
  'sed -i s/a/b/ README.md',
  'node -e "1"',
  'node scripts/other.mjs',
  'node scripts/check-shared-sync.mjs --update-baseline',
  'node .claude/skills/onion-architecture/scripts/check-layers.mjs --update-baseline',
  'pnpm install',
  'pnpm test',
  'cd server && pnpm exec vitest run',
  'npm i',
  'git commit -m x',
  'git checkout -- .',
  'git stash',
  'git push',
  'git branch new-branch',
  'git branch -v new-branch',
  'git branch -a new-branch',
  'git diff --output=x',
  'xargs rm',
];

// ---------- Bash: routes that an allowlist of names alone would leave open ----------
const ALLOWLIST_HOLES = [
  'find . "-delete"',
  'find . -name x -fprint0 out',
  'X=-delete; find . $X',
  'find . $(echo -delete)',
  'sort -o out README.md',
  'sort --output=out README.md',
  'sort --compress-program=./scripts/dev.sh README.md',
  'uniq README.md out',
  'rg --pre ./scripts/e2e.sh foo',
  'file -C -m magic',
  'node scripts/check-shared-sync.mjs "--update-baseline"',
  'X=--update-baseline; node scripts/check-shared-sync.mjs $X',
  'NODE_OPTIONS=--require=./x.js node scripts/check-shared-sync.mjs',
  'env NODE_OPTIONS=--require=./x.js node scripts/check-shared-sync.mjs',
  'PATH=/tmp/x:$PATH ls',
  'GIT_EXTERNAL_DIFF=./scripts/dev.sh git diff',
  'git -c core.fsmonitor=./scripts/dev.sh status',
  'git -c diff.external=./scripts/dev.sh diff',
  'git grep -O./scripts/dev.sh foo',
  'git grep --open-files-in-pager=./scripts/dev.sh foo',
  'sed -n 1,5p README.md',
  "awk '{print}' README.md",
  'echo `echo \\`./scripts/dev.sh\\``',
  'echo -delete | xargs find .',
  'git ls-files | xargs git rm',
  'PATH=/tmp/x; ls',
  // shell constructs around a command do not hide it
  '(rm x)',
  '{ rm x; }',
  'if true; then rm x; fi',
  'for f in a b; do rm $f; done',
  'time rm x',
  'exec rm x',
  'command rm x',
  'env -i rm x',
  'ls() { rm x; }',
  'cat <(rm x)',
  'ls\nrm x',
  'echo "$(echo "$(rm x)")"',
  '/usr/bin/rm x',
  'ls 2> err.txt',
  'ls &> out.txt',
  'cat <<EOF > x\nhello\nEOF',
];

// ---------- Bash: what implementation-planner.md allows ----------
const ALLOWED = [
  // git history and state
  'git log --oneline -5',
  'git log --format="%h %s; %an <%ae>" -3',
  'git blame README.md',
  'git show HEAD:CLAUDE.md',
  'git show HEAD@{1}',
  'git diff --stat HEAD~1',
  'git diff',
  'git status --short',
  'git grep -n "planner" -- .claude',
  'git -C server log -1',
  'git --no-pager log -3',
  'git branch --show-current',
  'git branch -a',
  'git branch -vv',
  'git branch --list "feat*"',
  'git branch --contains HEAD',
  'git remote -v',
  'git stash list',
  'git ls-files server | wc -l',
  'git --version',
  // listing and counting
  'ls',
  'ls -la server/src',
  'wc -l INSIGHTS.md',
  'find . -name "*.md" -not -path "./node_modules/*"',
  'find server/src -type f | wc -l',
  'find . \\( -name a -o -name b \\) -print',
  'du -sh server/src',
  'stat package.json',
  'pwd',
  // viewers
  'cat CLAUDE.md',
  'head -20 README.md',
  'tail -n 5 INSIGHTS.md',
  'grep -rn "TODO" server/src | head -5',
  'grep -c "a > b" README.md',
  'rg -n "foo(bar)" client/src',
  'diff server/src/vendor/shared/index.ts client/src/vendor/shared/index.ts',
  'git ls-files server | sort | uniq -c | sort -rn | head',
  'LC_ALL=C sort README.md',
  'echo "--- server; client ---"',
  'which node',
  'command -v pnpm',
  // moving around and combining
  'cd server && ls',
  'cd server; git log -1 --format=%H',
  'ls server 2>/dev/null',
  'ls nosuch 2>&1 | head -3',
  'ls nosuch &>/dev/null || echo missing',
  'ls $(git rev-parse --show-toplevel)/server',
  'wc -l `git ls-files "*.md"`',
  'git ls-files "*.md" | xargs wc -l',
  'for d in server client; do wc -l $d/CLAUDE.md; done',
  'if [ -f server/CLAUDE.md ]; then cat server/CLAUDE.md; fi',
  'ls server # the API package',
  'test -f specs/x/plan.md && echo exists || echo missing',
  'plan_file=README.md; wc -l "$plan_file"',
  'ls\ngit status\nwc -l README.md',
  'ls \\\n  -la',
  'find server/src -name "*.ts" | xargs grep -l "drizzle" | head',
  "git diff HEAD -- . ':(exclude)pnpm-lock.yaml'",
  '/usr/bin/find . -name x',
  'git.exe status',
  'echo hi >&2',
  'ls > "/dev/null"',
  // tool versions
  'node -v',
  'node --version',
  'pnpm -v',
  'npm --version',
  'pnpm ls --depth 0',
  'npm ls',
  // the two read-only checks
  'node scripts/check-shared-sync.mjs',
  'node .claude/skills/onion-architecture/scripts/check-layers.mjs',
  'node .claude/skills/onion-architecture/scripts/check-layers.mjs --all',
  'cd server && node ../.claude/skills/onion-architecture/scripts/check-layers.mjs',
];

for (const command of BYPASS) test(`bash blocked (bypass): ${command}`, () => expectBlocked(bash(command), command));
for (const command of STILL_BLOCKED) test(`bash blocked: ${command}`, () => expectBlocked(bash(command), command));
for (const command of ALLOWLIST_HOLES) test(`bash blocked (indirect): ${command}`, () => expectBlocked(bash(command), command));
for (const command of ALLOWED) test(`bash allowed: ${command}`, () => expectAllowed(bash(command), command));

test('bash blocked: assignment to a variable that is already exported', () => {
  const stdin = JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'PLANNER_GUARD_PROBE=2; ls' } });
  const r = spawnSync(process.execPath, [GUARD], { input: stdin, encoding: 'utf8', cwd: ROOT, env: { ...process.env, PLANNER_GUARD_PROBE: '1' } });
  expectBlocked({ status: r.status, stderr: r.stderr || '' }, 'exported variable');
});
test('bash blocked: a command the check cannot parse fails closed', () => {
  expectBlocked(bash(`${'$('.repeat(100000)}./scripts/e2e.sh`), 'deep nesting');
});

// ---------- Write / Edit ----------
test('Write specs/x/plan.md is allowed', () => expectAllowed(file('Write', 'specs/x/plan.md'), 'plan'));
test('Write specs/x/plan-v2.md is allowed', () => expectAllowed(file('Write', 'specs/x/plan-v2.md'), 'plan suffix'));
test('Write of a plan by absolute path is allowed', () => expectAllowed(file('Write', join(ROOT, 'specs', 'x', 'plan.md')), 'absolute'));
for (const pkg of ['server', 'client', 'reviewer-core', 'mcp']) {
  test(`Write ${pkg}/specs/x/plan.md is allowed`, () => expectAllowed(file('Write', `${pkg}/specs/x/plan.md`), pkg));
}
for (const path of ['e2e/specs/x/plan.md', 'server/src/specs/x/plan.md', 'server/clones/acme/specs/x/plan.md', 'server/specs/plan.md', 'server/specs/x/spec.md']) {
  test(`Write ${path} is blocked`, () => expectBlocked(file('Write', path), path));
}
test('Edit specs/x/plan.md is allowed', () => expectAllowed(file('Edit', 'specs/x/plan.md'), 'edit plan'));
test('Write server/src/app.ts is blocked', () => expectBlocked(file('Write', 'server/src/app.ts'), 'code'));
test('Write specs/x/spec.md is blocked', () => expectBlocked(file('Write', 'specs/x/spec.md'), 'spec'));
// Specifications belong to spec-creator: no tool, file name or folder lets the planner touch one.
for (const path of ['specs/x/spec.md', 'specs/x/ui.md', 'specs/x/spec-v2.md', 'client/specs/x/spec.md', 'client/specs/x/ui.md', 'specs/x/plan/../spec.md', 'specs/README.md']) {
  for (const tool of ['Write', 'Edit']) test(`${tool} ${path} is blocked (specification)`, () => expectBlocked(file(tool, path), path));
}
test('Write specs/plan.md (no feature folder) is blocked', () => expectBlocked(file('Write', 'specs/plan.md'), 'no feature'));
test('Write INSIGHTS.md is blocked', () => expectBlocked(file('Write', 'INSIGHTS.md'), 'insights'));
test('Write outside the repository is blocked', () => expectBlocked(file('Write', '../outside/specs/x/plan.md'), 'outside'));
test('Edit server/src/app.ts is blocked', () => expectBlocked(file('Edit', 'server/src/app.ts'), 'edit code'));
test('NotebookEdit is blocked', () => expectBlocked(run({ tool_name: 'NotebookEdit', tool_input: { notebook_path: 'x.ipynb' } }), 'notebook'));

// ---------- agent_type filter ----------
test('another agent is not affected', () => {
  expectAllowed(bash('./scripts/e2e.sh', { agent_type: 'implementer' }), 'implementer bash');
  expectAllowed(file('Write', 'server/src/app.ts', { agent_type: 'implementer' }), 'implementer write');
});
test(`agent_type ${AGENT} is checked`, () => {
  expectBlocked(bash('./scripts/e2e.sh', { agent_type: AGENT }), 'planner bash');
  expectBlocked(file('Write', 'specs/x/spec.md', { agent_type: AGENT }), 'planner spec');
  expectAllowed(file('Write', 'specs/x/plan.md', { agent_type: AGENT }), 'planner plan');
  expectAllowed(bash('git status', { agent_type: AGENT }), 'planner git status');
});
// The guard compares agent_type with the agent's name: after a rename on one side only it would pass everything.
test('the agent file exists under the name the guard checks and wires this guard', () => {
  assert.ok(existsSync(AGENT_FILE), `${AGENT_FILE} must exist`);
  const text = readFileSync(AGENT_FILE, 'utf8');
  assert.match(text, new RegExp(`^name: ${AGENT}\\r?$`, 'm'));
  assert.match(text, /\.claude\/hooks\/planner-write-guard\.mjs/);
});
test('a tool the guard does not cover passes', () => expectAllowed(run({ tool_name: 'Read', tool_input: { file_path: 'server/src/app.ts' } }), 'Read'));

// ---------- fail open (recorded on purpose: this is why every case above sends real JSON) ----------
test('empty input passes (fail open)', () => expectAllowed(runRaw(''), 'empty'));
test('broken JSON passes (fail open)', () => expectAllowed(runRaw('not json'), 'broken'));
