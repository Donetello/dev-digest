// PreToolUse hook for the `planner` subagent (wired in the frontmatter of .claude/agents/planner.md, matcher
// "Write|Edit|NotebookEdit|Bash"). The planner may create exactly one kind of file - a plan - and may use the shell
// only to look around. Blocks (exit 2) everything else:
//   Write / Edit : allowed only for specs/<feature>/.../plan*.md inside this repository.
//   Bash         : best-effort block of commands that write files, change git state, install packages, run arbitrary
//                  code or reach the network. This is a pattern check, not a sandbox: it reads the command text and
//                  can be fooled by sufficiently indirect shell. The agent prompt is the first line of defence.
// If the hook input carries `agent_type` and it is not `planner`, the hook does nothing, so wiring it globally by
// mistake cannot block other agents. Fails open on unreadable input or unexpected errors, like the other hooks here
// (when testing, make sure stdin is non-empty JSON - an empty input passes).
import { readFileSync } from 'node:fs';
import { dirname, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PLAN_FILE = /^specs\/(?:[^/]+\/)+plan[^/]*\.md$/;

function deny(msg) {
  process.stderr.write(
    `[planner guard] Заблоковано: ${msg}\n` +
      'Planner лише читає репозиторій і пише один файл плану: specs/<feature>/plan*.md. ' +
      'Для читання використовуй Read / Grep / Glob, у Bash - тільки команди перегляду (git log/show/diff/blame/status, ls, wc, find). ' +
      'Не обходь блок іншою командою: якщо без цієї дії план неможливий, напиши про це у відкритих питаннях.\n',
  );
  process.exit(2);
}

// ---------- Write / Edit ----------
function checkFile(filePath) {
  const abs = resolve(ROOT, String(filePath || ''));
  const rel = relative(ROOT, abs).replace(/\\/g, '/');
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) deny(`запис поза репозиторієм: «${filePath}».`);
  if (!PLAN_FILE.test(rel)) deny(`запис у «${rel}». Дозволено лише specs/<feature>/plan*.md.`);
}

// ---------- Bash ----------
// Remove quoted text so that words inside strings are not mistaken for commands, but keep command substitutions
// found inside double quotes, because the shell does run those.
function stripQuotes(cmd) {
  return cmd
    .replace(/'[^']*'/g, ' ')
    .replace(/"((?:[^"\\]|\\.)*)"/g, (_, inner) => {
      const subs = inner.match(/\$\([^)]*\)|`[^`]*`/g);
      return subs ? ` ${subs.join(' ')} ` : ' ';
    });
}

const DENY_COMMANDS = new Set([
  'rm', 'rmdir', 'mv', 'cp', 'mkdir', 'touch', 'truncate', 'chmod', 'chown', 'ln', 'dd', 'tee', 'shred', 'unlink',
  'install', 'patch', 'del', 'copy', 'move', 'ren',
  'curl', 'wget', 'gh', 'ssh', 'scp', 'docker', 'docker-compose', 'podman',
  'npx', 'bash', 'sh', 'zsh', 'eval', 'source', '.', 'powershell', 'pwsh', 'cmd',
  'python', 'python3', 'py', 'perl', 'ruby', 'tsx', 'ts-node', 'deno', 'bun',
  'kill', 'pkill', 'taskkill', 'start',
]);
const WRAPPERS = new Set(['sudo', 'command', 'env', 'time', 'nohup', 'exec', 'if', 'then', 'else', 'elif', 'do', 'while', 'until', '!']);
const XARGS_FLAGS_WITH_VALUE = new Set(['-I', '-n', '-P', '-d', '-L', '-s', '-E']);

const GIT_READ = new Set([
  'log', 'show', 'diff', 'blame', 'status', 'grep', 'ls-files', 'ls-tree', 'rev-parse', 'rev-list', 'describe',
  'shortlog', 'cat-file', 'merge-base', 'name-rev', 'for-each-ref', 'diff-tree', 'whatchanged', 'count-objects',
  'check-ignore', 'var', 'help', 'version', '--version',
]);
const READONLY_SCRIPTS = [
  /(^|\/)scripts\/check-shared-sync\.mjs$/,
  /(^|\/)\.claude\/skills\/onion-architecture\/scripts\/check-layers\.mjs$/,
];

function checkGit(args, segment) {
  let i = 0;
  while (i < args.length && args[i].startsWith('-')) {
    if (args[i] === '-C' || args[i] === '-c') i += 2;
    else i += 1;
  }
  const sub = args[i];
  const rest = args.slice(i + 1);
  if (!sub) return;
  if (rest.some((a) => a.startsWith('--output'))) deny(`git ${sub} з --output пише у файл.`);
  if (GIT_READ.has(sub)) return;
  if (sub === 'branch') {
    const ok = rest.every((a) => /^(-a|-r|-v|-vv|--all|--remotes|--list|--show-current|--contains|--merged|--no-merged)$/.test(a) || !a.startsWith('-'));
    const listing = rest.length === 0 || rest.some((a) => a.startsWith('-'));
    if (ok && listing) return;
    deny(`«${segment}» створює або змінює гілку.`);
  }
  if (sub === 'remote' && (rest.length === 0 || rest[0] === '-v' || rest[0] === 'show' || rest[0] === 'get-url')) return;
  if (sub === 'tag' && (rest.length === 0 || rest[0] === '-l' || rest[0] === '--list')) return;
  if (sub === 'config' && rest.some((a) => /^(--get|--get-all|--list|-l)$/.test(a))) return;
  if ((sub === 'stash' || sub === 'worktree') && rest[0] === 'list') return;
  if (sub === 'stash' && rest[0] === 'show') return;
  if (sub === 'reflog' && (rest.length === 0 || rest[0] === 'show')) return;
  deny(`«git ${sub}» змінює стан репозиторію або не входить до команд перегляду.`);
}

function checkSegment(segment) {
  let words = segment.trim().split(/\s+/).filter(Boolean);
  // drop leading keywords, wrappers and VAR=value assignments; unwrap xargs
  for (;;) {
    if (!words.length) return;
    const w = words[0];
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w) || WRAPPERS.has(w)) { words = words.slice(1); continue; }
    if (w === 'xargs') {
      words = words.slice(1);
      while (words.length && words[0].startsWith('-')) words = words.slice(XARGS_FLAGS_WITH_VALUE.has(words[0]) ? 2 : 1);
      continue;
    }
    break;
  }
  const cmd = words[0].replace(/^.*[\\/]/, '').replace(/\.exe$/i, '');
  const args = words.slice(1);
  const shown = words.join(' ').slice(0, 120);

  if (DENY_COMMANDS.has(cmd)) deny(`команда «${cmd}» («${shown}»).`);
  if (cmd === 'git') return checkGit(args, shown);
  if (cmd === 'find' && args.some((a) => /^-(delete|exec|execdir|ok|okdir|fprint|fprintf|fls)$/.test(a))) deny(`«${shown}»: find із дією, що змінює або запускає.`);
  if (cmd === 'sed' && args.some((a) => a === '--in-place' || a.startsWith('--in-place=') || /^-[a-zA-Z]*i/.test(a))) deny(`«${shown}»: sed -i редагує файл.`);
  if (cmd === 'node' || cmd === 'nodejs') {
    if (args.length === 1 && /^(-v|--version)$/.test(args[0])) return;
    const script = (args[0] || '').replace(/\\/g, '/');
    if (READONLY_SCRIPTS.some((re) => re.test(script)) && !args.includes('--update-baseline')) return;
    deny(`«${shown}»: node дозволено лише для версії та перевірок check-shared-sync / check-layers без --update-baseline.`);
  }
  if (cmd === 'npm' || cmd === 'pnpm' || cmd === 'yarn') {
    if (args.length && /^(-v|--version|ls|list|why)$/.test(args[0])) return;
    deny(`«${shown}»: менеджер пакетів дозволено лише для -v / ls / why. Тести й збірки запускає implementer.`);
  }
}

function checkBash(command) {
  const stripped = stripQuotes(String(command || ''));
  // redirects: allow only "to /dev/null" and fd duplication (2>&1); any other ">" writes a file
  const noSafeRedirects = stripped.replace(/\d*&?>>?\s*\/dev\/null/g, ' ').replace(/\d*>&\d+/g, ' ');
  if (noSafeRedirects.includes('>')) deny('перенаправлення виводу у файл (`>` / `>>`).');
  for (const segment of noSafeRedirects.split(/&&|\|\||[;|\n(){}`]|\$\(|&/)) checkSegment(segment);
}

function main() {
  let input;
  try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { return; }
  if (input.agent_type && input.agent_type !== 'planner') return;
  const tool = input.tool_name;
  const ti = input.tool_input || {};
  if (tool === 'Write' || tool === 'Edit') checkFile(ti.file_path);
  else if (tool === 'NotebookEdit') deny('NotebookEdit planner не потрібен.');
  else if (tool === 'Bash') checkBash(ti.command);
}

try { main(); } catch { /* fail open */ }
process.exit(0);
