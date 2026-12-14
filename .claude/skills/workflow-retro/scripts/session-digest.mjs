// Digest of Claude Code transcripts for `/workflow-retro deep`. Read-only: prints to stdout, writes nothing.
//
//   node session-digest.mjs --list                      recent sessions of this project (id, date, title, first prompt)
//   node session-digest.mjs <session-id> [<id> ...]     digest of each session and its subagents (id prefix of 8+ is enough)
//   node session-digest.mjs --scan <file>               exit 1 if a ledger file contains something that looks private
//
// Only this project's transcript folder is searched, plus those of its worktrees and of its parent folder (a session
// may have been started one level up). Every printed excerpt goes through redact(); that is best effort, not a guarantee.
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const PRIVATE = [
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g],
  ['token', /\b(?:sk|pk|rk)[-_][A-Za-z0-9_-]{16,}|\bgh[opusr]_[A-Za-z0-9]{20,}|\bgithub_pat_\w{20,}|\bxox[abeprs]-[\w-]{10,}|\bAKIA[0-9A-Z]{16}\b|\bAIza[\w-]{30,}|\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]*/g],
  ['credential', /\b(?:Bearer\s+[\w.~+/-]{16,}=*|[a-z][a-z+]*:\/\/[^\s:/@]+:[^\s@/]+@)/gi],
  ['credential', /\b[\w-]*(?:api[_-]?key|secret|token|passw(?:or)?d)["']?\s*[:=]\s*["']?(?!\d+\b)[^\s"',;]{8,}/gi],
  ['e-mail', /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/gi],
  ['home path', /(?:\b[A-Za-z]:[\\/]+|\/[a-z]\/|\/)(?:Users|home)[\\/]+[^\\/\s"'`]+/gi],
];

export const redact = (s) => PRIVATE.reduce((t, [name, re]) => t.replace(re, `[${name}]`), String(s));
// A ledger names repository files by relative path, so there any absolute Windows path is a mistake too.
const IN_LEDGER = [...PRIVATE, ['absolute path', /(?<![\w/])[A-Za-z]:[\\/](?!\/)/]];
export function scan(text) {
  return text.split(/\r?\n/).flatMap((line, i) =>
    [...new Set(IN_LEDGER.filter(([, re]) => line.search(re) >= 0).map(([name]) => name))].map((name) => ({ line: i + 1, name })));
}

const oneLine = (s, n) => {
  const t = redact(s).replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
};
const textOf = (c) => (typeof c === 'string' ? c : (Array.isArray(c) ? c : []).map((b) => b.text ?? '').join('\n'));
const blocks = (o) => (Array.isArray(o.message?.content) ? o.message.content : []);
const k = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
const mins = (a, b) => (a && b ? `${Math.round((Date.parse(b) - Date.parse(a)) / 60000)} min` : '?');
const cell = (s) => String(s).replace(/\|/g, '\\|');

export function parse(text) {
  const rows = [];
  let bad = 0;
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try { rows.push(JSON.parse(line)); } catch { bad++; }
  }
  return { rows, bad };
}

const target = (input = {}) =>
  String(input.file_path ?? input.command ?? input.pattern ?? input.skill ?? input.description ?? input.url ?? '');

export function analyse({ rows, bad }) {
  const usage = new Map(); // message.id -> usage: one API response is written as several rows with the same id
  const calls = new Map(); // tool_use id -> { name, input }
  const r = {
    bad, prompts: [], tools: {}, errors: [], denied: 0, interrupts: 0, compactions: 0,
    skillsRead: new Set(), skillsInvoked: new Set(), reads: {}, derived: [], title: '', report: '',
  };
  let lastText = '';
  for (const o of rows) {
    if (o.timestamp) { r.start ??= o.timestamp; r.end = o.timestamp; }
    if (o.gitBranch) r.branch = o.gitBranch;
    if (o.type === 'custom-title') r.title = o.customTitle ?? r.title;
    if (o.type === 'derived-from') r.derived = o.sessions ?? r.derived;
    if (o.type === 'system' && o.subtype === 'compact_boundary') r.compactions++;

    if (o.type === 'assistant' && o.message) {
      const u = o.message.usage;
      if (u) {
        const prev = usage.get(o.message.id);
        if (!prev || (u.output_tokens ?? 0) >= (prev.u.output_tokens ?? 0)) usage.set(o.message.id, { u, model: o.message.model });
      }
      for (const b of blocks(o)) {
        if (b.type === 'text' && b.text?.trim()) lastText = b.text;
        if (b.type !== 'tool_use') continue;
        calls.set(b.id, b);
        r.tools[b.name] = (r.tools[b.name] ?? 0) + 1;
        if (b.name === 'SubagentHandback') r.report = textOf(b.input?.message ?? JSON.stringify(b.input));
        if (b.name === 'Skill') r.skillsInvoked.add(b.input?.skill);
        if (b.name === 'Read') { const p = target(b.input); r.reads[p] = (r.reads[p] ?? 0) + 1; }
        if (['Read', 'Bash', 'PowerShell', 'Grep'].includes(b.name)) {
          const where = `${target(b.input)} ${b.input?.path ?? ''}`;
          for (const m of where.matchAll(/([\w-]+)[\\/]SKILL\.md/g)) r.skillsRead.add(m[1]);
        }
      }
    }

    if (o.type === 'user' && !o.isMeta && !o.isCompactSummary) {
      const results = blocks(o).filter((b) => b.type === 'tool_result');
      if (o.permissionDecision && o.permissionDecision.decision !== 'accept') r.denied++;
      for (const b of results.filter((x) => x.is_error)) {
        const c = calls.get(b.tool_use_id);
        r.errors.push({ tool: c?.name ?? '?', target: target(c?.input), text: textOf(b.content) });
      }
      const text = textOf(o.message?.content);
      if (/\[Request interrupted by user/.test(text)) r.interrupts++;
      else if (!results.length && text.trim() && (o.origin ? o.origin.kind === 'human' : o.promptSource !== 'system' && !/^\s*<(task-notification|agent-message)/.test(text))) {
        r.prompts.push({ at: o.timestamp, text });
      }
    }
  }
  r.report ||= lastText;
  r.tokens = { calls: usage.size, output: 0, input: 0, write: 0, read: 0, peak: 0, models: new Set() };
  for (const { u, model } of usage.values()) {
    const [i, w, c] = [u.input_tokens ?? 0, u.cache_creation_input_tokens ?? 0, u.cache_read_input_tokens ?? 0];
    r.tokens.output += u.output_tokens ?? 0;
    r.tokens.input += i;
    r.tokens.write += w;
    r.tokens.read += c;
    r.tokens.peak = Math.max(r.tokens.peak, i + w + c);
    if (model && model !== '<synthetic>') r.tokens.models.add(model);
  }
  return r;
}

const tokens = (t) => `${t.calls} calls · out ${k(t.output)} · new in ${k(t.input + t.write)} · cache read ${k(t.read)} · peak context ${k(t.peak)}`;
const list = (s) => [...s].filter(Boolean).join(', ') || '—';

function errorLines(errors, max) {
  const groups = new Map();
  for (const e of errors) {
    const key = `${e.tool}|${oneLine(e.text, 80)}`;
    const g = groups.get(key) ?? { ...e, n: 0 };
    g.n++;
    groups.set(key, g);
  }
  const all = [...groups.values()].sort((a, b) => b.n - a.n);
  const out = all.slice(0, max).map((g) => `- ${g.n}× ${g.tool} \`${oneLine(g.target, 110).replace(/`/g, "'")}\` → ${oneLine(g.text, 200)}`);
  if (all.length > max) out.push(`- … and ${all.length - max} more kinds of error`);
  return out;
}

function transcriptDirs(cwd) {
  const base = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'projects');
  const enc = (p) => p.replace(/[^A-Za-z0-9]/g, '-').toLowerCase();
  const own = enc(resolve(cwd));
  const parent = enc(dirname(resolve(cwd)));
  if (!existsSync(base)) return [];
  return readdirSync(base)
    .filter((d) => { const l = d.toLowerCase(); return l === own || l.startsWith(`${own}--claude-worktrees-`) || l === parent; })
    .map((d) => join(base, d));
}

function sessionFiles(cwd) {
  return transcriptDirs(cwd).flatMap((d) => readdirSync(d).filter((f) => f.endsWith('.jsonl')).map((f) => join(d, f)))
    .map((file) => ({ file, id: basename(file, '.jsonl'), mtime: statSync(file).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
}

function digest({ file, id }, knownSkills) {
  const s = analyse(parse(readFileSync(file, 'utf8')));
  const out = [`# Session ${id}`, ''];
  out.push(`- Title: ${oneLine(s.title || '—', 120)} · branch ${s.branch ?? '?'} · ${s.start?.slice(0, 16)} → ${s.end?.slice(0, 16)} (${mins(s.start, s.end)} wall clock, includes idle time)`);
  out.push(`- Models: ${list(s.tokens.models)} · ${tokens(s.tokens)}`);
  out.push(`- Compactions: ${s.compactions} · interrupted by the owner: ${s.interrupts} · tool calls denied: ${s.denied} · unreadable rows: ${s.bad}`);
  out.push(`- Tools: ${Object.entries(s.tools).sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n} ${c}`).join(', ') || '—'}`);
  out.push(`- Skills: invoked ${list(s.skillsInvoked)} · SKILL.md opened ${list(s.skillsRead)}`);
  const from = s.derived.filter((d) => d.id && d.id !== id);
  out.push(`- Continues: ${from.map((d) => `${d.id} (${d.via})`).join(', ') || '— (no earlier session recorded)'}`);

  out.push('', `## Owner's messages (${s.prompts.length})`, '');
  s.prompts.forEach((p, i) => out.push(`${i + 1}. ${p.at?.slice(5, 16)} ${oneLine(p.text, 400)}`));

  out.push('', `## Tool errors in the main session (${s.errors.length})`, '', ...(s.errors.length ? errorLines(s.errors, 15) : ['—']));
  const again = Object.entries(s.reads).filter(([, n]) => n > 2).sort((a, b) => b[1] - a[1]).slice(0, 8);
  if (again.length) out.push('', '## Files read 3+ times', '', ...again.map(([p, n]) => `- ${n}× ${oneLine(p, 160)}`));

  const dir = join(dirname(file), id, 'subagents');
  const agents = (existsSync(dir) ? readdirSync(dir) : []).filter((f) => /^agent-.*\.jsonl$/.test(f)).map((f) => {
    let meta = {};
    try { meta = JSON.parse(readFileSync(join(dir, f.replace(/\.jsonl$/, '.meta.json')), 'utf8')); } catch { /* no meta: the row says so */ }
    return { id: basename(f, '.jsonl'), meta, a: analyse(parse(readFileSync(join(dir, f), 'utf8'))) };
  }).sort((x, y) => String(x.a.start).localeCompare(String(y.a.start)));

  out.push('', `## Subagents (${agents.length})`, '');
  if (!agents.length) { out.push('—'); return out.join('\n'); }
  out.push('| Agent | Task | Model | Time | Tokens | Errors / denied | SKILL.md opened | Named in its report, not opened |', '|---|---|---|---|---|---|---|---|');
  for (const { id: aid, meta, a } of agents) {
    const named = knownSkills.filter((n) => new RegExp(`(?<![\\w-])${n}(?![\\w-])`).test(a.report) && !a.skillsRead.has(n) && !a.skillsInvoked.has(n));
    out.push(`| ${[
      `${meta.agentType ?? '?'} ${aid}${meta.spawnDepth > 1 ? ` (depth ${meta.spawnDepth})` : ''}`, oneLine(meta.description ?? '?', 80), list(a.tokens.models),
      mins(a.start, a.end), tokens(a.tokens), `${a.errors.length} / ${a.denied}`, list(new Set([...a.skillsRead, ...a.skillsInvoked])), list(named),
    ].map(cell).join(' | ')} |`);
  }
  for (const { id: aid, meta, a } of agents) {
    out.push('', `### ${meta.agentType ?? '?'} ${aid}`, '', `Report starts: ${oneLine(a.report || '—', 500)}`);
    if (a.errors.length) out.push('', ...errorLines(a.errors, 5));
  }
  out.push('', `Transcript: projects/${basename(dirname(file))}/${id}.jsonl, agents in ${id}/subagents/<agent id>.jsonl`);
  return out.join('\n');
}

function main(argv) {
  if (argv[0] === '--scan') {
    if (!argv[1] || !existsSync(argv[1])) { console.error(`No such file: ${argv[1] ?? '(none given)'}`); return 2; }
    const hits = scan(readFileSync(argv[1], 'utf8'));
    for (const h of hits) console.log(`${argv[1]}:${h.line} looks like: ${h.name}`);
    console.log(hits.length ? `${hits.length} suspicious line(s)` : 'clean');
    return hits.length ? 1 : 0;
  }
  if (!argv.length) { console.error('Usage: session-digest.mjs --list | <session-id> [...] | --scan <file>'); return 2; }
  const files = sessionFiles(process.cwd());
  if (!files.length) { console.error('No transcripts found for this project: run from the repository root.'); return 2; }
  if (argv[0] === '--list') {
    for (const f of files.slice(0, 30)) {
      const s = analyse(parse(readFileSync(f.file, 'utf8')));
      console.log(`${f.id} · ${s.start?.slice(0, 16)} → ${s.end?.slice(0, 16)} · ${oneLine(s.title || '—', 70)} · ${oneLine(s.prompts[0]?.text ?? '—', 110)}`);
    }
    return 0;
  }
  const skillsDir = join(process.cwd(), '.claude', 'skills');
  const known = existsSync(skillsDir) ? readdirSync(skillsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) : [];
  let code = 0;
  for (const arg of [...new Set(argv)]) {
    const found = arg.length >= 8 ? files.filter((f) => f.id.startsWith(arg)) : [];
    if (found.length !== 1) {
      console.error(`${arg}: ${found.length ? 'several sessions match' : 'no such session in this project'} (see --list)`);
      code = 1;
      continue;
    }
    console.log(`${digest(found[0], known)}\n`);
  }
  return code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
