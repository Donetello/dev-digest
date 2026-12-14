// Run: node --test .claude/skills/workflow-retro/scripts/session-digest.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyse, parse, redact, scan } from './session-digest.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'session-digest.mjs');
const jsonl = (...rows) => rows.map((r) => JSON.stringify(r)).join('\n');
const usage = (output_tokens, read = 100) => ({ input_tokens: 2, cache_creation_input_tokens: 10, cache_read_input_tokens: read, output_tokens });
const assistant = (id, content, u) => ({ type: 'assistant', timestamp: '2026-12-13T10:00:00Z', message: { id, model: 'm1', usage: u, content } });
const user = (content, extra = {}) => ({ type: 'user', timestamp: '2026-12-13T10:05:00Z', message: { content }, ...extra });

test('one API response written as several rows is counted once', () => {
  const a = analyse(parse(jsonl(
    assistant('a', [{ type: 'thinking' }], usage(5)),
    assistant('a', [{ type: 'text', text: 'hi' }], usage(50)),
    assistant('b', [{ type: 'text', text: 'done' }], usage(7, 300)),
  )));
  assert.equal(a.tokens.calls, 2);
  assert.equal(a.tokens.output, 57);
  assert.equal(a.tokens.peak, 312);
  assert.equal(a.report, 'done');
});

test("only the owner's own messages count as prompts", () => {
  const a = analyse(parse(jsonl(
    user('Зроби X', { origin: { kind: 'human' } }),
    user('<task-notification>agent done', { origin: { kind: 'task-notification' } }),
    user('hook text', { isMeta: true }),
    user('summary of the earlier chat', { isCompactSummary: true }),
    user([{ type: 'text', text: '[Request interrupted by user]' }]),
  )));
  assert.deepEqual(a.prompts.map((p) => p.text), ['Зроби X']);
  assert.equal(a.interrupts, 1);
});

test('errors carry the call that caused them; denials and opened skills are counted', () => {
  const a = analyse(parse(`${jsonl(
    assistant('a', [
      { type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'npm test' } },
      { type: 'tool_use', id: 't2', name: 'Read', input: { file_path: 'D:\\r\\.claude\\skills\\zod\\SKILL.md' } },
      { type: 'tool_use', id: 't3', name: 'SubagentHandback', input: { message: 'Skills applied: zod, security' } },
    ], usage(1)),
    user([{ type: 'tool_result', tool_use_id: 't1', is_error: true, content: 'Exit code 1' }], { permissionDecision: { decision: 'reject' } }),
  )}\nnot json`));
  assert.deepEqual(a.errors, [{ tool: 'Bash', target: 'npm test', text: 'Exit code 1' }]);
  assert.equal(a.denied, 1);
  assert.deepEqual([...a.skillsRead], ['zod']);
  assert.equal(a.report, 'Skills applied: zod, security');
  assert.equal(a.bad, 1);
});

// Built at run time so that the repository holds no string that looks like a real key.
const FAKE = [`sk-ant-${'a1'.repeat(12)}`, `ghp_${'Z9'.repeat(15)}`, `postgres://u:${'p'.repeat(9)}@db:5432/x`,
  `OPENAI_API_KEY=${'q'.repeat(20)}`, `someone@${'example'}.com`, ['C:', 'Users', 'someone', 'x.txt'].join('\\'), '/home/someone/x'];
for (const s of FAKE) {
  test(`private text is hidden and found: ${s.slice(0, 12)}…`, () => {
    assert.ok(!redact(`before ${s} after`).includes(s));
    assert.equal(scan(`ok\n${s}`)[0]?.line, 2);
  });
}
test('ordinary ledger text is clean', () => {
  assert.deepEqual(scan('F1 · `server/src/app.ts:12` · out 48k tokens: 120 calls · https://example.com/a · 10:30 · max_tokens: 4096'), []);
});

test('command line: digest with a subagent, unknown id, --scan exit codes', () => {
  const root = mkdtempSync(join(tmpdir(), 'retro-'));
  try {
    const repo = join(root, 'repo');
    const id = '11111111-2222-3333-4444-555555555555';
    const dir = join(root, 'cfg', 'projects', repo.replace(/[^A-Za-z0-9]/g, '-'));
    mkdirSync(join(dir, id, 'subagents'), { recursive: true });
    mkdirSync(join(repo, '.claude', 'skills', 'zod'), { recursive: true });
    writeFileSync(join(dir, `${id}.jsonl`), jsonl(user('Зроби X', { origin: { kind: 'human' } }), assistant('a', [{ type: 'text', text: 'ok' }], usage(3))));
    writeFileSync(join(dir, id, 'subagents', 'agent-a1.jsonl'), jsonl(assistant('a', [{ type: 'text', text: 'Skills applied: zod' }], usage(3))));
    writeFileSync(join(dir, id, 'subagents', 'agent-a1.meta.json'), JSON.stringify({ agentType: 'implementer', description: 'tasks 1-5' }));
    const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: repo, encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: join(root, 'cfg') } });

    const ok = run('11111111');
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /implementer agent-a1 \| tasks 1-5 \|.*\| — \| zod \|/);
    assert.equal(run('99999999').status, 1);
    assert.equal(run('1').status, 1);
    assert.equal(run().status, 2);
    writeFileSync(join(repo, 'l.md'), 'fine');
    assert.equal(run('--scan', 'l.md').status, 0);
    writeFileSync(join(repo, 'l.md'), FAKE[1]);
    assert.equal(run('--scan', 'l.md').status, 1);
    assert.equal(run('--scan', 'none.md').status, 2);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
