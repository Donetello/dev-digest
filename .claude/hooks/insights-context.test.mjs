// Tests for insights-context.mjs. Run from the repository root: node --test .claude/hooks/insights-context.test.mjs
// The hook runs as a child process against a temporary project folder, and once against this repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const HOOK = join(HERE, 'insights-context.mjs');
const LIMIT = 9500;

function run(root, prompt, cwd = root) {
  const r = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ prompt, cwd }),
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
  });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}
function withProject(files, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'insights-context-'));
  try {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const entry = (title) => `- **${title}** · 2026-12-15 · confirmed\n  body of ${title}\n`;

test('a large root file does not push out the entries of the module', () =>
  withProject({
    'INSIGHTS.md': Array.from({ length: 200 }, (_, i) => entry(`root entry number ${i} ${'x'.repeat(60)}`)).join(''),
    'server/INSIGHTS.md': `# server\n\n${entry('pr_files trap')}`,
  }, (dir) => {
    const out = run(dir, 'fix the server');
    assert.match(out, /### server\/INSIGHTS\.md\n3: pr_files trap\n/);
    assert.match(out, /### INSIGHTS\.md\n1: root entry number 0 /);
    assert.match(out, /…ще \d+ назв не вмістилось/);
    assert.ok(out.length <= LIMIT, `${out.length} chars`);
  }));

test('titles only, with the line number; a title may hold ** inside', () =>
  withProject({ 'INSIGHTS.md': `# x\r\n\r\n${entry('ring is `domain/**`, not `x.ts`').replaceAll('\n', '\r\n')}- plain item\r\n` }, (dir) => {
    const out = run(dir, 'hello');
    assert.match(out, /\n3: ring is `domain\/\*\*`, not `x\.ts`\n/);
    assert.doesNotMatch(out, /body of|plain item/);
  }));

test('a module is picked by the prompt or by the working folder; the others are named', () =>
  withProject({ 'INSIGHTS.md': entry('root'), 'mcp/INSIGHTS.md': entry('tool list'), 'client/INSIGHTS.md': entry('tokens') }, (dir) => {
    assert.match(run(dir, 'перевір mcp сервер'), /### mcp\/INSIGHTS\.md\n1: tool list/);
    const byFolder = run(dir, 'hello', join(dir, 'client'));
    assert.match(byFolder, /### client\/INSIGHTS\.md\n1: tokens/);
    assert.doesNotMatch(byFolder, /### mcp/);
    assert.match(byFolder, /переглянь його файл сам: [^\n]*mcp\/INSIGHTS\.md/);
  }));

test('a file without entries says so; no files - no output; broken stdin does not fail', () => {
  withProject({ 'INSIGHTS.md': '# empty\n' }, (dir) => assert.match(run(dir, 'x'), /### INSIGHTS\.md\n\(записів немає\)/));
  withProject({}, (dir) => assert.equal(run(dir, 'x'), ''));
  assert.equal(spawnSync(process.execPath, [HOOK], { input: 'not json', cwd: ROOT }).status, 0);
});

// The real files: every package that has notes is known to the hook, every entry has a title the hook can read, and
// the root file together with any one module fits without a cut. Red here = shorten titles or consolidate the notes.
for (const name of readdirSync(ROOT).filter((d) => d !== 'node_modules' && existsSync(join(ROOT, d, 'INSIGHTS.md')))) {
  test(`this repository: root + ${name} are listed in full`, () => {
    const out = run(ROOT, `${name}/`);
    const count = (f) => (readFileSync(join(ROOT, f), 'utf8').match(/^- \*\*/gm) || []).length;
    const listed = (f) => {
      const block = out.split(`\n### ${f}\n`)[1];
      assert.ok(block !== undefined, `${f} is not listed: is the module missing in MODULES?`);
      return (block.split('\n### ')[0].match(/^\d+: /gm) || []).length;
    };
    assert.equal(listed(`${name}/INSIGHTS.md`), count(`${name}/INSIGHTS.md`));
    assert.equal(listed('INSIGHTS.md'), count('INSIGHTS.md'));
    assert.ok(out.length <= LIMIT, `${out.length} chars`);
  });
}
