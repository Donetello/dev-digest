// Tests for agent-guard.mjs. Run from the repository root: node --test .claude/hooks/agent-guard.test.mjs
// The hook is started as a child process with the policy name as its argument and the hook input on stdin, exactly
// as the frontmatter of the five agents wires it. Every case sends non-empty JSON: the hook fails open on empty or
// broken input, so a broken harness would otherwise report false passes. That fail-open behaviour has its own tests
// at the end. The paths named below are never created, with one exception: the spec-creator lifecycle tests need real
// spec files, so they make specs/zz-guard-test-<pid>/ and remove it afterwards.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const GUARD = join(HERE, 'agent-guard.mjs');

function runRaw(policy, stdin) {
  const r = spawnSync(process.execPath, [GUARD, ...(policy ? [policy] : [])], { input: stdin, encoding: 'utf8', cwd: ROOT });
  return { status: r.status, stderr: r.stderr || '' };
}
function run(policy, input, agentType) {
  const stdin = JSON.stringify(agentType ? { ...input, agent_type: agentType } : input);
  assert.ok(stdin.length > 2, 'the test must send non-empty JSON');
  return runRaw(policy, stdin);
}
const fileInput = (tool, filePath) => ({ tool_name: tool, tool_input: { file_path: filePath } });
const bashInput = (command) => ({ tool_name: 'Bash', tool_input: { command } });

function expectAllowed(r, label) {
  assert.equal(r.status, 0, `${label}: expected exit 0, got ${r.status}. stderr: ${r.stderr}`);
  assert.equal(r.stderr, '', `${label}: an allowed call must not print to stderr`);
}
function expectBlocked(r, label, pattern = /\[agent guard: /) {
  assert.equal(r.status, 2, `${label}: expected exit 2, got ${r.status}. stderr: ${r.stderr}`);
  assert.ok(r.stderr.trim().length > 0, `${label}: a blocked call must explain itself on stderr`);
  assert.match(r.stderr, pattern, `${label}: unexpected message`);
}
const expectStatus = (r, status, label, policy) =>
  status === 0 ? expectAllowed(r, label) : expectBlocked(r, label, new RegExp(`\\[agent guard: ${policy}\\]`));

// [tool, path, expected exit code]
function fileCases(policy, cases) {
  for (const [tool, filePath, status] of cases) {
    test(`${policy}: ${tool} ${filePath} -> ${status}`, () => expectStatus(run(policy, fileInput(tool, filePath)), status, filePath, policy));
  }
}
// [command, expected exit code]
function bashCases(policy, cases) {
  for (const [command, status] of cases) {
    test(`${policy}: bash ${JSON.stringify(command)} -> ${status}`, () => expectStatus(run(policy, bashInput(command)), status, command, policy));
  }
}

const AGENT_CARD_TEST = 'client/src/app/agents/_components/AgentCard/AgentCard.test.tsx';

// ---------- test-writer: Write / Edit ----------
fileCases('test-writer', [
  ['Write', AGENT_CARD_TEST, 0],
  ['Write', join(ROOT, ...AGENT_CARD_TEST.split('/')), 0], // absolute path
  ['Write', 'client/src/app/agents/_components/AgentCard/AgentCard.tsx', 2],
  ['Write', 'client/src/vendor/ui/primitives/Markdown.test.tsx', 2],
  ['Write', 'client/src/test/setup.ts', 2],
  ['Write', 'client/src/test/zz-new-fixture.ts', 0], // create-only: the file does not exist
  ['Write', 'client/vitest.config.ts', 2],
  ['Write', 'client/package.json', 2],
  ['Edit', 'server/test/routes-smoke.test.ts', 0],
  ['Write', 'server/test/zz-new.it.test.ts', 0],
  ['Write', 'server/src/app.ts', 2],
  ['Edit', 'server/test/helpers/pg.ts', 2], // create-only: tracked by git
  ['Write', 'server/test/helpers/zz-new-helper.ts', 0],
  ['Write', 'reviewer-core/test/run.test.ts', 0],
  ['Write', 'reviewer-core/src/prompt.ts', 2],
  ['Write', 'mcp/test/tools.test.ts', 0],
  ['Write', 'mcp/test/helpers/zz-new-helper.ts', 0],
  ['Write', 'mcp/test/nested/x.test.ts', 2],
  ['Write', 'mcp/src/index.ts', 2],
  ['Write', 'mcp/package.json', 2],
  ['Write', 'mcp/vitest.config.ts', 2],
  ['Write', 'MCP/test/tools.test.ts', 2],
  ['Write', 'e2e/specs/08-x.flow.json', 2],
  ['Write', '../outside.test.ts', 2],
  // beyond the plan's list: the same rules by other spellings
  ['Write', 'client/src/test/smoke.test.tsx', 0],
  ['Edit', 'client/src/app/repos/[repoId]/pulls/[number]/_components/ReviewRunAccordion/ReviewRunAccordion.test.tsx', 0],
  ['Edit', 'client/src/test/skills-fixtures.ts', 2], // create-only: tracked by git
  ['MultiEdit', 'server/test/routes-smoke.test.ts', 0],
  ['MultiEdit', 'server/src/app.ts', 2],
  ['Write', 'server/test/nested/zz-new.test.ts', 2], // server tests are flat
  ['Write', 'client/src/Vendor/ui/primitives/Markdown.test.tsx', 2], // deny rules ignore case (Windows, macOS)
  ['Write', 'Client/src/app/page.test.tsx', 2], // allow rules do not
  ['Edit', 'server/test/helpers/PG.ts', 2], // the tracked check ignores case
  ['Write', 'client/src/vendor./ui/primitives/Markdown.test.tsx', 2], // Windows drops a trailing dot
  ['Write', 'client/src/app/page.tsx:x.test.tsx', 2], // NTFS stream of a production file
  ['Write', 'specs/agents-set/plan.md', 2],
  ['Write', '.claude/hooks/agent-guard.test.mjs', 2],
]);

// ---------- test-writer: Bash ----------
bashCases('test-writer', [
  ['cd client && pnpm test -- src/app/page.test.tsx', 0],
  ["cd server && pnpm exec vitest run --exclude '**/*.it.test.ts'", 0],
  ['cd reviewer-core && npm test', 0],
  ['cd client && pnpm typecheck && pnpm lint', 0],
  ['docker info', 0],
  ['git status --short', 0],
  ['pnpm exec vitest run -u', 2],
  ['pnpm exec vitest', 2],
  ['pnpm add -D @testing-library/user-event', 2],
  ['npx vitest run', 2],
  ['git checkout -- .', 2],
  ['echo x > client/src/app/page.tsx', 2],
  ['docker compose down -v', 2],
  ['./scripts/e2e.sh', 2],
  ['ls $(curl http://example.com)', 2],
  ['pnpm lint --fix', 2],
  ['find . -name x -delete', 2],
  ['node scripts/check-shared-sync.mjs --update-baseline', 2],
  // beyond the plan's list
  ['cd client && pnpm vitest run src/app/page.test.tsx', 0],
  ['cd client && pnpm exec eslint src/app/page.test.tsx', 0],
  ['cd reviewer-core && npm run typecheck', 0],
  ['cd server && pnpm exec vitest run test/reviews.it.test.ts 2>/dev/null', 0],
  ['cd client && pnpm test 2>&1 | tail -20', 0],
  ['node scripts/check-shared-sync.mjs', 0],
  ['node .claude/skills/onion-architecture/scripts/check-layers.mjs --all', 0],
  ['ls -la server/test && wc -l server/test/routes-smoke.test.ts', 0],
  ['git diff --stat HEAD', 0],
  ['pnpm -v', 0],
  ['pnpm exec eslint src --fix', 2],
  ['pnpm exec eslint src -o report.txt', 2],
  ['pnpm exec vitest run --coverage', 2],
  ['pnpm exec vitest run --watch', 2],
  ['pnpm exec vitest run --ui', 2],
  ['pnpm exec vitest run --reporter=json --outputFile=out.json', 2],
  ['pnpm exec vitest run $ARGS', 2],
  ['pnpm vitest', 2],
  ['pnpm --dir client test', 2],
  ['pnpm install', 2],
  ['pnpm dlx cowsay', 2],
  ['pnpm typecheck --outDir build', 2],
  ['pnpm exec tsc --noEmit', 2],
  ['pnpm db:migrate', 2],
  ['npm run build', 2],
  ['npm exec vitest run', 2],
  ['npm i', 2],
  ['node --test .claude/hooks/agent-guard.test.mjs', 2], // plan-verifier only
  ['node -e "1"', 2],
  ['docker info --format x', 2],
  ['docker ps', 2],
  ['NODE_OPTIONS=--require=./x.js pnpm test', 2],
  ['ls | xargs pnpm test', 2],
  ['bash -c "pnpm test"', 2],
  ['cat x | sh', 2],
  ['pnpm test > out.txt', 2],
  ['echo "$(rm x)"', 2],
  ['ls `./scripts/dev.sh`', 2],
  ['"rm" -rf x', 2],
  ['git commit -m x', 2],
  ['git diff --output=x', 2],
  ['sed -i s/a/b/ README.md', 2],
  ['cp a b', 2],
  ['curl http://example.com', 2],
]);

// ---------- test-writer: other tools ----------
test('test-writer: NotebookEdit -> 2', () =>
  expectStatus(run('test-writer', { tool_name: 'NotebookEdit', tool_input: { notebook_path: 'x.ipynb' } }), 2, 'notebook', 'test-writer'));
test('test-writer: PowerShell -> 2', () =>
  expectStatus(run('test-writer', { tool_name: 'PowerShell', tool_input: { command: 'Get-ChildItem' } }), 2, 'powershell', 'test-writer'));
test('test-writer: a tool the guard does not cover passes', () =>
  expectAllowed(run('test-writer', fileInput('Read', 'server/src/app.ts')), 'Read'));

// ---------- doc-writer ----------
fileCases('doc-writer', [
  ['Write', 'docs/architecture/review-flow.md', 0],
  ['Write', 'server/docs/data-model.md', 0],
  ['Edit', 'docs/README.md', 0],
  ['Write', 'docs/agent-prompts/README.md', 0],
  ['Write', 'docs/skills/test-quality/edge-cases.md', 2],
  ['Write', 'docs/agent-prompts/general-reviewer.md', 2],
  ['Write', 'server/README.md', 2],
  ['Write', 'README.md', 2],
  ['Write', 'docs/CLAUDE.md', 2],
  ['Write', 'server/docs/INSIGHTS.md', 2],
  ['Write', 'specs/x/plan.md', 2],
  ['Write', 'server/src/app.ts', 2],
  ['Write', 'docs/notes.txt', 2],
  // beyond the plan's list
  ['Edit', 'docs/agent-prompts/choosing-a-model.md', 0],
  ['Write', 'client/docs/how-to/add-a-route.md', 0],
  ['Write', 'reviewer-core/docs/pipeline.md', 0],
  ['Write', 'e2e/docs/flows.md', 0],
  ['Write', 'docs/adr/0001-one-guard.md', 0],
  ['Write', 'docs/INSIGHTS-archive.md', 2],
  ['Write', 'docs/nested/claude.md', 2], // deny rules ignore case
  ['Write', 'docs/Skills/test-quality/edge-cases.md', 2],
  ['Write', 'docs/skills./test-quality/edge-cases.md', 2], // Windows drops a trailing dot
  ['Write', 'docs/AGENT-~1/general-reviewer.md', 2], // 8.3 short name of agent-prompts
  ['Write', 'docs/../server/README.md', 2],
  ['Write', 'docs/page.MD', 2],
  ['Write', 'TESTING.md', 2],
  ['Write', '.claude/agents/README.md', 2],
  ['Write', 'server/test/zz-new.test.ts', 2],
  ['Write', '../outside/docs/x.md', 2],
]);
bashCases('doc-writer', [
  ['git log --oneline -5', 0],
  ['cd client && pnpm test', 2],
  ['node scripts/check-shared-sync.mjs', 2],
  // beyond the plan's list
  ['ls docs && find docs -name "*.md"', 0],
  ['git diff --stat HEAD -- docs', 0],
  ['pnpm -v', 0],
  ['pnpm lint', 2],
  ['docker info', 2],
  ['echo x > docs/x.md', 2],
]);
test('doc-writer: NotebookEdit -> 2', () =>
  expectStatus(run('doc-writer', { tool_name: 'NotebookEdit', tool_input: { notebook_path: 'docs/x.ipynb' } }), 2, 'notebook', 'doc-writer'));

// ---------- architecture-reviewer ----------
fileCases('architecture-reviewer', [
  ['Write', 'docs/x.md', 2],
  ['Edit', 'server/src/app.ts', 2],
  ['MultiEdit', 'server/test/routes-smoke.test.ts', 2],
]);
bashCases('architecture-reviewer', [
  ['node .claude/skills/onion-architecture/scripts/check-layers.mjs --all', 0],
  ['node .claude/skills/onion-architecture/scripts/check-layers.mjs --all --update-baseline', 2],
  ['cd server && pnpm lint', 0],
  ['node scripts/check-shared-sync.mjs', 0],
  ['cd client && pnpm test', 2],
  ['git diff --stat HEAD', 0],
  // beyond the plan's list
  ['cd client && pnpm lint', 0],
  ['cd server && pnpm typecheck', 0],
  ['cd client && pnpm exec eslint src/app', 0],
  ['git diff --name-status origin/main...HEAD', 0],
  ['cd server && node ../.claude/skills/onion-architecture/scripts/check-layers.mjs', 0],
  ['cd server && pnpm lint --fix', 2],
  ['cd server && pnpm exec eslint . --cache', 2],
  ['cd server && pnpm exec vitest run', 2],
  ['docker info', 2],
  ['node --test .claude/hooks/agent-guard.test.mjs', 2],
  ['./scripts/e2e.sh', 2],
]);
test('architecture-reviewer: PowerShell -> 2', () =>
  expectStatus(run('architecture-reviewer', { tool_name: 'PowerShell', tool_input: { command: 'Get-ChildItem' } }), 2, 'powershell', 'architecture-reviewer'));

// ---------- plan-verifier ----------
fileCases('plan-verifier', [
  ['Edit', 'specs/agents-set/plan.md', 2],
  ['Write', 'server/test/zz-new.test.ts', 2],
]);
bashCases('plan-verifier', [
  ["cd server && pnpm exec vitest run --exclude '**/*.it.test.ts'", 0],
  ['node --test .claude/hooks/agent-guard.test.mjs', 0],
  ['git stash', 2],
  ['pnpm exec vitest', 2],
  // beyond the plan's list
  ['docker info', 0],
  ['git stash list', 0],
  ['git rev-parse --short HEAD', 0],
  ['node scripts/check-shared-sync.mjs', 0],
  ['cd client && pnpm test && pnpm typecheck && pnpm lint', 0],
  ['node --test', 2],
  ['node --test server/src/db/seed.ts', 2], // only *.test.{mjs,cjs,js}: --test would run any other script
  ['node --test a.test.mjs b.test.mjs', 2],
  ['node --test --watch .claude/hooks/agent-guard.test.mjs', 2],
  ['node scripts/other.mjs', 2],
  ['pnpm exec vitest run -u', 2],
  ['./scripts/e2e.sh', 2],
  ['docker compose up -d', 2],
]);
test('plan-verifier: a command the check cannot parse fails closed', () =>
  expectStatus(run('plan-verifier', bashInput(`${'$('.repeat(100000)}./scripts/e2e.sh`)), 2, 'deep nesting', 'plan-verifier'));

// ---------- where a script runs: only in a package folder ----------
// A script run (tests, lint, typecheck, the two check scripts, node --test) executes whatever the folder it runs in
// says: `npm test` in e2e/ drives a browser against a live stack, and server/clones/ holds other people's
// repositories. The guard follows `cd` through the command text, starting from `cwd` of the hook input (when the
// input has none - from the folder of the hook process, here the repository root).
const TEST_RUN_FOLDERS = [
  ['cd e2e && npm test', 2],
  ['npm test', 2], // the repository root is not a package
  ['cd server/clones/acme && npm test', 2],
  ['cd server/test && pnpm exec vitest run', 2], // the package folder itself, not a folder inside it
  ['cd client/../e2e && npm test', 2],
  ['cd Server && pnpm test', 2], // the same folder on Windows, but not the name the guard knows
  ['cd $PKG && pnpm test', 2],
  ['cd - && pnpm test', 2],
  ['cd && pnpm test', 2],
  // a `cd` that may not run, or runs in another shell, settles nothing
  ['cd e2e || cd server; npm test', 2],
  ['cd e2e; false && cd server; npm test', 2],
  ['if true; then cd server; fi; pnpm test', 2],
  ['(cd server); npm test', 2],
  ['cd server | cat; pnpm test', 2],
  ['cd server & pnpm test', 2],
  ['cd e2e && echo $(npm test)', 2],
  ['cd client; pnpm test', 0],
  ['cd ./reviewer-core/ && npm test', 0],
  ['cd mcp && npm test', 0],
  ['cd mcp/test && npm test', 2],
  ['cd mcp/node_modules/zod && npm test', 2],
  ['(cd server && pnpm test)', 0],
  ['git status --short && cd server && pnpm test', 0],
  ['cd server && pnpm test && cd ../client && pnpm test', 0],
  ['cd server && pnpm test; cd ../client && pnpm test', 0],
];
bashCases('test-writer', TEST_RUN_FOLDERS);
bashCases('plan-verifier', TEST_RUN_FOLDERS);

// [cwd of the hook input, command, expected exit code]
for (const [cwd, command, status] of [
  [join(ROOT, 'e2e'), 'npm test', 2],
  [join(ROOT, 'e2e'), '(cd ../server); npm test', 2],
  [join(ROOT, 'server'), 'cd ../e2e && echo $(npm test)', 2],
  [join(ROOT, 'e2e'), 'cat <<EOF\ncd ../server\nEOF\nnpm test', 2], // the `cd` is text of a here-document
  [join(ROOT, 'server', 'clones', 'acme'), 'pnpm test', 2],
  [join(ROOT, 'server'), 'pnpm test', 0],
  [join(ROOT, 'client'), 'cd ../server && pnpm test', 0],
  [dirname(ROOT), `cd ${basename(ROOT)}/server && pnpm test`, 0], // a session opened in the parent folder
  [dirname(ROOT), 'cd server && pnpm test', 2],
]) {
  test(`test-writer: bash ${JSON.stringify(command)} with cwd ${relative(ROOT, cwd) || '.'} -> ${status}`, () =>
    expectStatus(run('test-writer', { ...bashInput(command), cwd }), status, command, 'test-writer'));
}

// The argument checks, in a folder where the run itself is allowed. The same commands further up run at the
// repository root, where the folder rule alone would block them - so here the reason is checked too.
// [command, what the message must name]
for (const [command, reason] of [
  ['cd client && pnpm exec vitest run -u', /аргумент «-u»/],
  ['cd client && pnpm exec vitest run --coverage', /аргумент «--coverage»/],
  ['cd client && pnpm exec vitest run --watch', /аргумент «--watch»/],
  ['cd client && pnpm exec vitest run --ui', /аргумент «--ui»/],
  ['cd client && pnpm exec vitest run --reporter=json --outputFile=out.json', /аргумент «--outputFile=out\.json»/],
  ['cd client && pnpm exec vitest run $ARGS', /записані явно/],
  ['cd client && pnpm exec vitest', /watch-режим/],
  ['cd client && pnpm vitest', /watch-режим/],
  ['cd client && pnpm lint --fix', /без додаткових аргументів/],
  ['cd client && pnpm typecheck --outDir build', /без додаткових аргументів/],
  ['cd client && pnpm exec eslint src --fix', /аргумент «--fix»/],
  ['cd client && pnpm exec eslint src -o report.txt', /аргумент «-o»/],
  ['cd client && NODE_OPTIONS=--require=./x.js pnpm test', /змінна середовища «NODE_OPTIONS»/],
  ['cd client && ls | xargs pnpm test', /записані явно/],
  ['cd client && pnpm test > out.txt', /перенаправлення/],
  ['cd client && pnpm --dir ../e2e test', /дозволено лише/],
]) {
  test(`test-writer: bash ${JSON.stringify(command)} -> 2, for its own reason`, () =>
    expectBlocked(run('test-writer', bashInput(command)), command, reason));
}

bashCases('architecture-reviewer', [
  ['pnpm lint', 2],
  ['cd server/clones/acme && pnpm lint', 2],
  ['cd server/clones/acme && pnpm exec eslint .', 2],
  ['cd server/clones/acme && npm run typecheck', 2],
  ['cd e2e && npm run typecheck', 0], // tsc --noEmit: e2e has no lint and its tests stay closed
  ['cd mcp && npm run typecheck', 0],
  ['cd mcp && npm test', 2], // this agent runs no tests
  ['cd server/clones/acme && node scripts/check-shared-sync.mjs', 2],
  ['node server/clones/acme/scripts/check-shared-sync.mjs', 2],
  ['cd client && node ../scripts/check-shared-sync.mjs', 0],
]);
bashCases('plan-verifier', [
  ['node --test server/clones/acme/x.test.mjs', 2],
  ['cd server/clones/acme && node --test x.test.mjs', 2],
  ['node --test client/node_modules/pkg/x.test.js', 2],
  ['node --test ../outside.test.mjs', 2],
  ['cd .claude/hooks && node --test agent-guard.test.mjs', 0],
]);

// ---------- spec-creator: where a spec may be written ----------
const DRAFT = '# Spec: X\nSpec ID: SPEC-01\nStatus: draft\n\n## Goals / Non-goals\nold text\n';
const writeInput = (filePath, content) => ({ tool_name: 'Write', tool_input: { file_path: filePath, content } });
const editInput = (filePath, oldString, newString) => ({
  tool_name: 'Edit',
  tool_input: { file_path: filePath, old_string: oldString, new_string: newString },
});
for (const [filePath, status] of [
  ['specs/zz-new/spec.md', 0],
  ['server/specs/zz-new/spec.md', 0],
  ['client/specs/zz-new/spec.md', 0],
  ['reviewer-core/specs/zz-new/spec.md', 0],
  ['mcp/specs/zz-new/spec.md', 0],
  [join(ROOT, 'client', 'specs', 'zz-new', 'spec.md'), 0], // absolute path
  ['e2e/specs/zz-new/spec.md', 2], // executable flows live there
  ['specs/spec.md', 2], // no feature folder
  ['specs/zz-new/nested/spec.md', 2],
  ['specs/zz-new/plan.md', 2], // the planner's file
  ['specs/zz-new/notes.md', 2],
  ['specs/zz-new/spec.json', 2],
  ['specs/ZZ-New/spec.md', 2], // kebab-case only
  ['Specs/zz-new/spec.md', 2],
  ['specs/README.md', 2],
  ['server/specs/README.md', 2],
  ['specs/../server/src/spec.md', 2],
  ['specs/zz-new./spec.md', 2], // Windows drops a trailing dot
  ['specs/zz-new/spec.md:x', 2], // NTFS stream
  ['docs/zz-new/spec.md', 2],
  ['server/src/modules/zz-new/spec.md', 2],
  ['server/clones/acme/specs/zz-new/spec.md', 2],
  ['.claude/agents/spec.md', 2],
  ['CLAUDE.md', 2],
  ['../outside/specs/zz-new/spec.md', 2],
]) {
  test(`spec-creator: Write a draft to ${filePath} -> ${status}`, () =>
    expectStatus(run('spec-creator', writeInput(filePath, DRAFT)), status, filePath, 'spec-creator'));
}
for (const [label, content] of [
  ['approved', DRAFT.replace('draft', 'approved')],
  ['implemented', DRAFT.replace('draft', 'implemented')],
  ['the unfilled template line', DRAFT.replace('draft', 'draft | approved | implemented')],
  ['no status line', '# Spec: X\n\ntext\n'],
  ['a status line only below the header', '# Spec: X\n\n## Goals\nStatus: draft\n'],
  ['two status lines', DRAFT.replace('Status: draft', 'Status: draft\nStatus: approved')],
]) {
  test(`spec-creator: Write a new spec with ${label} -> 2`, () =>
    expectBlocked(run('spec-creator', writeInput('specs/zz-new/spec.md', content)), label, /Status: draft/));
}
test('spec-creator: Write of ui.md without a spec beside it -> 2', () =>
  expectBlocked(run('spec-creator', writeInput('specs/zz-new/ui.md', '# UI')), 'ui first', /spec\.md/));

// Specs written before the status line existed belong to the owner: no status, no change.
fileCases('spec-creator', [
  ['Write', 'specs/blast-radius/spec.md', 2],
  ['Edit', 'specs/skills/spec.md', 2],
  ['Edit', 'specs/skills/ui.md', 2],
  ['Edit', 'specs/blast-radius/plan.md', 2],
  ['NotebookEdit', 'specs/zz-new/spec.md', 2],
]);

test('spec-creator: a spec may be changed while it is a draft and not after', () => {
  const rel = `specs/zz-guard-test-${process.pid}`;
  const dir = join(ROOT, rel);
  const spec = `${rel}/spec.md`;
  const ui = `${rel}/ui.md`;
  assert.ok(!existsSync(dir), 'the scratch feature folder must not exist');
  mkdirSync(dir);
  try {
    for (const eol of ['\n', '\r\n']) {
      const draft = DRAFT.replace(/\n/g, eol);
      writeFileSync(join(dir, 'spec.md'), draft);
      expectAllowed(run('spec-creator', editInput(spec, 'old text', 'new text')), 'edit a draft');
      expectAllowed(run('spec-creator', writeInput(spec, DRAFT.replace('old', 'new'))), 'rewrite a draft');
      expectAllowed(run('spec-creator', writeInput(ui, '# UI')), 'ui beside a draft');
      // the agent may not approve its own spec, whichever way the edit is cut
      expectBlocked(run('spec-creator', editInput(spec, 'Status: draft', 'Status: approved')), 'approve', /Status: draft/);
      expectBlocked(run('spec-creator', editInput(spec, 'draft', 'approved')), 'approve, word only', /Status: draft/);
      expectBlocked(run('spec-creator', editInput(spec, 'SPEC-01\nStatus: draft', 'SPEC-01\nStatus: implemented')), 'approve, two lines', /Status: draft/);
      expectBlocked(run('spec-creator', editInput(spec, 'Status: draft\n', '')), 'drop the status', /Status: draft/);
      expectBlocked(run('spec-creator', writeInput(spec, DRAFT.replace('draft', 'approved'))), 'rewrite as approved', /Status: draft/);
      for (const status of ['approved', 'implemented']) {
        writeFileSync(join(dir, 'spec.md'), draft.replace('draft', status));
        expectBlocked(run('spec-creator', editInput(spec, 'old text', 'new text')), `edit ${status}`, /затверджен/);
        expectBlocked(run('spec-creator', editInput(spec, status, 'draft')), `reopen ${status}`, /затверджен/);
        expectBlocked(run('spec-creator', writeInput(spec, DRAFT)), `overwrite ${status}`, /затверджен/);
        expectBlocked(run('spec-creator', writeInput(ui, '# UI')), `ui beside ${status}`, /затверджен/);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
bashCases('spec-creator', [
  ['grep -rhoE "^Spec ID: SPEC-[0-9]+" specs server/specs client/specs reviewer-core/specs mcp/specs', 0],
  ['git log --oneline -5 && ls specs', 0],
  ['echo x > specs/zz-new/spec.md', 2],
  ['mkdir specs/zz-new', 2],
  ['cp specs/skills/spec.md server/src/x.md', 2],
  ['sed -i s/draft/approved/ specs/zz-new/spec.md', 2],
  ['node scripts/unpack-design.mjs x.html out', 2],
  ['cd client && pnpm test', 2],
  ['git checkout -b x', 2],
  ['curl http://example.com', 2],
]);
test('spec-creator: the frontmatter of the agent wires this policy', () => {
  const agent = readFileSync(join(ROOT, '.claude', 'agents', 'spec-creator.md'), 'utf8');
  assert.match(agent, /agent-guard\.mjs", "spec-creator"\]/);
  assert.match(agent, /matcher: "Write\|Edit\|MultiEdit\|NotebookEdit\|Bash\|PowerShell"/);
});

// ---------- configuration: which policy applies ----------
test('no policy argument and no agent_type -> 2 (misconfigured)', () =>
  expectBlocked(run(null, fileInput('Write', 'docs/x.md')), 'no policy', /misconfigured/));
test('unknown policy argument -> 2 (misconfigured)', () =>
  expectBlocked(run('foo', fileInput('Write', 'docs/x.md')), 'policy foo', /misconfigured/));
test('no policy argument, agent_type test-writer: the policy comes from agent_type -> 2 for production code', () =>
  expectStatus(run(null, fileInput('Write', 'client/src/app/page.tsx'), 'test-writer'), 2, 'policy from agent_type', 'test-writer'));
test('no policy argument, agent_type test-writer: a test file -> 0', () =>
  expectAllowed(run(null, fileInput('Write', 'client/src/app/page.test.tsx'), 'test-writer'), 'policy from agent_type, allowed'));
test('no policy argument, agent_type without a policy -> 2 (misconfigured)', () =>
  expectBlocked(run(null, fileInput('Write', 'docs/x.md'), 'implementer'), 'agent_type implementer', /misconfigured/));
test('policy test-writer, agent_type planner: another agent is not affected -> 0', () =>
  expectAllowed(run('test-writer', fileInput('Write', 'server/src/app.ts'), 'planner'), 'foreign agent'));
test('policy test-writer, agent_type test-writer: checked -> 2', () =>
  expectStatus(run('test-writer', fileInput('Write', 'server/src/app.ts'), 'test-writer'), 2, 'own agent', 'test-writer'));

// ---------- fail open (recorded on purpose: this is why every case above sends real JSON) ----------
test('empty stdin passes (fail open)', () => expectAllowed(runRaw('test-writer', ''), 'empty'));
test('empty stdin passes even without a policy (fail open)', () => expectAllowed(runRaw(null, ''), 'empty, no policy'));
test('broken JSON passes (fail open)', () => expectAllowed(runRaw('test-writer', 'not json'), 'broken'));
