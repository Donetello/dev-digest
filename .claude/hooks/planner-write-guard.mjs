// PreToolUse hook for the `implementation-planner` subagent (wired in the frontmatter of
// .claude/agents/implementation-planner.md, matcher "Write|Edit|NotebookEdit|Bash"). The planner may create exactly one kind of file - a plan - and may use the shell
// only to look around. Blocks (exit 2) everything else:
//   Write / Edit : allowed only for specs/<feature>/.../plan*.md inside this repository - in the root specs/ or in the
//                  one of a module (server, client, reviewer-core, mcp; not e2e, whose specs/ holds executable flows).
//                  spec.md and ui.md belong to spec-creator and are blocked like everything else.
//   Bash         : allowlist. A command passes only if its name is a known view-only command (VIEW_COMMANDS, read-only
//                  git, tool versions, the two read-only check scripts) and its arguments cannot turn it into a
//                  writer or a launcher. Anything else is blocked, including every program called by path
//                  (./scripts/e2e.sh) or by a name that is not on the list. This is a check of the command text, not
//                  a sandbox: sufficiently indirect shell can still fool it. The agent prompt is the first line of
//                  defence. Tests: node --test .claude/hooks/planner-write-guard.test.mjs
// If the hook input carries `agent_type` and it is not AGENT, the hook does nothing, so wiring it globally by
// mistake cannot block other agents. Fails open on unreadable input or unexpected errors, like the other hooks here
// (when testing, make sure stdin is non-empty JSON - an empty input passes).
import { readFileSync } from 'node:fs';
import { dirname, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
// The `name` in the agent's frontmatter. Rename the agent without this constant and the guard silently stops checking.
const AGENT = 'implementation-planner';
const PLAN_FILE = /^(?:(?:server|client|reviewer-core|mcp)\/)?specs\/(?:[^/]+\/)+plan[^/]*\.md$/;

function deny(msg) {
  process.stderr.write(
    `[implementation-planner guard] Заблоковано: ${msg}\n` +
      'Implementation planner лише читає репозиторій і пише один файл плану: [<модуль>/]specs/<feature>/plan*.md. ' +
      'Специфікації (spec.md, ui.md) пише spec-creator. ' +
      'Для читання використовуй Read / Grep / Glob, у Bash - тільки команди перегляду (git log/show/diff/blame/status, ls, wc, find, cat/head/tail/grep), ' +
      'версії інструментів і перевірки check-shared-sync / check-layers. ' +
      'Не обходь блок іншою командою: якщо без цієї дії план неможливий, напиши про це у відкритих питаннях.\n',
  );
  process.exit(2);
}

// ---------- Write / Edit ----------
function checkFile(filePath) {
  const abs = resolve(ROOT, String(filePath || ''));
  const rel = relative(ROOT, abs).replace(/\\/g, '/');
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) deny(`запис поза репозиторієм: «${filePath}».`);
  if (!PLAN_FILE.test(rel)) deny(`запис у «${rel}». Дозволено лише [<модуль>/]specs/<feature>/plan*.md.`);
}

// ---------- Bash ----------
// Characters that stay as they are when they come from inside quotes or after a backslash. Every other character
// becomes "_": quoted text can then neither split a command nor hide one, while a quoted name or flag stays readable
// ("rm" is still rm, "-delete" is still -delete).
const INERT = /[A-Za-z0-9_.\/:=,@%+*?~^\[\]-]/;
const inert = (ch) => (INERT.test(ch) ? ch : '_');

// Resolves shell quoting. Returns the texts to check: the command itself and, separately, the body of every command
// substitution ($(...) or backticks, also inside double quotes - the shell runs those). In each text a substitution
// is replaced by a bare "$", quotes and escapes are resolved as described above, and comments are dropped.
function flatten(src) {
  const texts = [];
  let i = 0;
  const scan = (closer) => {
    let text = '';
    let depth = 0;
    const substitution = (end) => { texts.push(scan(end)); text += '$'; };
    while (i < src.length) {
      const c = src[i];
      const next = src[i + 1];
      if (c === '\\') {
        if (next === '`') deny('екранований бектик (вкладена підстановка команд).');
        i += 2;
        if (next === '\r' && src[i] === '\n') i += 1; // line continuation, CRLF
        else if (next !== undefined && next !== '\n') text += inert(next);
        continue;
      }
      if (c === "'") {
        const end = src.indexOf("'", i + 1);
        const stop = end === -1 ? src.length : end;
        for (const ch of src.slice(i + 1, stop)) text += inert(ch);
        i = stop + 1;
        continue;
      }
      if (c === '"') {
        i += 1;
        while (i < src.length && src[i] !== '"') {
          const d = src[i];
          const after = src[i + 1];
          if (d === '\\') {
            if (after === '`') deny('екранований бектик (вкладена підстановка команд).');
            if (after !== undefined && after !== '\n') text += inert(after);
            i += 2;
          } else if (d === '$' && after === '(') {
            i += 2;
            substitution(')');
          } else if (d === '`') {
            i += 1;
            substitution('`');
          } else {
            text += d === '$' ? '$' : inert(d);
            i += 1;
          }
        }
        i += 1;
        continue;
      }
      if (c === '$' && (next === "'" || next === '"')) deny("лапки виду $'...' або $\"...\": їхній вміст неможливо перевірити.");
      if (c === '$' && next === '(') {
        i += 2;
        substitution(')');
        continue;
      }
      if (c === '`') {
        i += 1;
        if (closer === '`') return text;
        substitution('`');
        continue;
      }
      if (c === '#' && (text === '' || /[\s;|&(]$/.test(text))) {
        while (i < src.length && src[i] !== '\n') i += 1; // comment up to the end of the line
        continue;
      }
      if (c === '(') depth += 1;
      else if (c === ')') {
        if (closer === ')' && depth === 0) {
          i += 1;
          return text;
        }
        depth -= 1;
      }
      text += c;
      i += 1;
    }
    return text;
  };
  texts.unshift(scan(null));
  return texts;
}

// The allowlist. The names in VIEW_COMMANDS are the entries shared by every agent in the "Bash allowlist" table of
// specs/agents-set/plan.md, so that this hook and .claude/hooks/agent-guard.mjs (when it exists) agree on what
// "looking" means. A name counts only when it is bare (or /usr/bin/<name>, /bin/<name>): "./ls" is not ls.
const VIEW_COMMANDS = new Set([
  'cd', 'pwd', 'ls', 'wc', 'cat', 'head', 'tail', 'grep', 'rg', 'diff', 'sort', 'uniq', 'cut', 'echo', 'printf', 'true',
  'which', 'basename', 'dirname', 'realpath', 'stat', 'file', 'du', 'find',
]);
const SHELL_TESTS = new Set(['test', '[', '[[', 'false']);
const PACKAGE_MANAGERS = new Set(['npm', 'pnpm', 'yarn']);
const KEYWORDS = new Set(['if', 'then', 'else', 'elif', 'fi', 'do', 'done', 'while', 'until', '!', '{', '}']);
const WRAPPERS = new Set(['command', 'env', 'time', 'exec']);
const XARGS_FLAGS_WITH_VALUE = new Set(['-I', '-n', '-P', '-d', '-L', '-s', '-E']);

// Arguments that make a view command write a file or start another program.
const positionals = (args) => {
  const dd = args.indexOf('--');
  const before = dd === -1 ? args : args.slice(0, dd);
  return before.filter((a) => a === '-' || !a.startsWith('-')).length + (dd === -1 ? 0 : args.length - dd - 1);
};
const ARG_CHECKS = {
  find: (args) => args.some((a) => /^-(delete|exec|execdir|ok|okdir|fprint.*|fls)$/.test(a)) && 'find із дією, що змінює або запускає',
  sort: (args) => args.some((a) => /^-[^-]*o/.test(a) || /^--(o|co)/.test(a)) && 'sort -o / --output пише у файл, --compress-program запускає програму',
  uniq: (args) => positionals(args) > 1 && 'другий файл в uniq - це файл виводу',
  rg: (args) => args.some((a) => /^--(pre|hostname-bin)/.test(a)) && 'rg --pre / --hostname-bin запускає програму',
  file: (args) => args.some((a) => /^-[^-]*C/.test(a) || a.startsWith('--comp')) && 'file -C пише magic.mgc',
};

// VAR=value. In front of a command the variable goes into that command's environment, so only names that cannot
// change what the command runs are accepted there (NODE_OPTIONS, PATH, GIT_* and the like are not). On its own it is
// a scratch shell variable - fine unless the name is already exported, because then the new value is exported too.
const SAFE_ENV = /^(LC_[A-Z]+|LANG|LANGUAGE|TZ|NO_COLOR|FORCE_COLOR|COLUMNS|TERM)$/;
function checkAssignment(word, beforeCommand) {
  const name = word.slice(0, word.indexOf('='));
  if (SAFE_ENV.test(name) || /^(GIT_PAGER|PAGER)=cat$/.test(word)) return;
  if (beforeCommand) deny(`змінна середовища «${name}» перед командою може змінити те, що команда запускає.`);
  if (process.env[name] !== undefined || /^(PATH|IFS|ENV|BASH_ENV)$/.test(name)) deny(`присвоєння змінній середовища «${name}».`);
}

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
  for (; i < args.length && args[i].startsWith('-'); i += 1) {
    const a = args[i];
    if (a === '-C') i += 1;
    // "-c key=value" is not accepted: core.fsmonitor, diff.external, core.pager and others make git start a program.
    else if (!/^(--no-pager|-P|--no-optional-locks|--literal-pathspecs|--version|--help|-v|-h)$/.test(a)) {
      deny(`«${segment}»: глобальна опція git «${a}» не дозволена (лише -C <dir>, --no-pager, --no-optional-locks).`);
    }
  }
  const sub = args[i];
  const rest = args.slice(i + 1);
  if (!sub) return;
  if (rest.some((a) => a.startsWith('--output'))) deny(`git ${sub} з --output пише у файл.`);
  if (sub === 'grep' && rest.some((a) => /^-[^-]*O/.test(a) || a.startsWith('--open'))) deny('git grep -O відкриває файли у зовнішній програмі.');
  if (GIT_READ.has(sub)) return;
  if (sub === 'branch') {
    const ok = rest.every((a) => /^(-a|-r|-v|-vv|--all|--remotes|--list|--show-current|--contains|--merged|--no-merged)$/.test(a) || !a.startsWith('-'));
    // a bare name creates a branch even next to -v / -a / -r ("git branch -v x"); only these options make it a pattern
    const named = rest.some((a) => !a.startsWith('-'));
    const listing = !named || rest.some((a) => /^(--list|--contains|--merged|--no-merged)$/.test(a));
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
  const assignments = [];
  let viaXargs = false;
  // drop leading keywords, wrappers and VAR=value assignments; unwrap xargs
  while (words.length) {
    const w = words[0];
    if (w === 'for' && words[2] === 'in') return; // "for x in a b": a list of words, the body is its own segment
    if (w === 'command' && /^-[vV]$/.test(words[1] || '')) return; // "command -v name" only prints where name is
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w)) { assignments.push(w); words = words.slice(1); continue; }
    if (KEYWORDS.has(w) || WRAPPERS.has(w)) { words = words.slice(1); continue; }
    if (w === 'xargs') {
      viaXargs = true;
      words = words.slice(1);
      while (words.length && words[0].startsWith('-')) words = words.slice(XARGS_FLAGS_WITH_VALUE.has(words[0]) ? 2 : 1);
      continue;
    }
    break;
  }
  for (const a of assignments) checkAssignment(a, words.length > 0);
  if (!words.length) return;

  const shown = words.join(' ').slice(0, 120);
  const bare = words[0].replace(/^\/(usr\/)?bin\//, '');
  if (/[\\/]/.test(bare)) deny(`«${shown}»: запуск програми за шляхом. Дозволені лише команди перегляду за іменем.`);
  const cmd = bare.replace(/\.exe$/i, '');
  const args = words.slice(1);
  // Where the arguments decide whether a command is harmless, they must be readable in the command text: a variable,
  // a command substitution or xargs input could carry "-delete" or "--update-baseline" past this check.
  const literalArgs = () => {
    if (viaXargs || args.some((a) => a.includes('$'))) {
      deny(`«${shown}»: аргументи «${cmd}» мають бути записані явно - без $VAR, $(...) і без xargs.`);
    }
  };

  if (cmd === 'git') {
    literalArgs();
    return checkGit(args, shown);
  }
  if (cmd === 'node' || cmd === 'nodejs') {
    literalArgs();
    if (args.length === 1 && /^(-v|--version)$/.test(args[0])) return;
    // the two scripts take no options except --update-baseline (writes) and, for check-layers, --all
    if (READONLY_SCRIPTS.some((re) => re.test(args[0] || '')) && args.slice(1).every((a) => a === '--all')) return;
    deny(`«${shown}»: node дозволено лише для версії та перевірок check-shared-sync / check-layers без --update-baseline.`);
  }
  if (PACKAGE_MANAGERS.has(cmd)) {
    literalArgs();
    if (args.length && /^(-v|--version|ls|list|why)$/.test(args[0])) return;
    deny(`«${shown}»: менеджер пакетів дозволено лише для -v / ls / why. Тести й збірки запускає implementer.`);
  }
  if (SHELL_TESTS.has(cmd)) return;
  if (!VIEW_COMMANDS.has(cmd)) deny(`«${shown}»: «${cmd}» не входить до команд перегляду.`);
  const argCheck = ARG_CHECKS[cmd];
  if (argCheck) {
    literalArgs();
    const problem = argCheck(args);
    if (problem) deny(`«${shown}»: ${problem}.`);
  }
}

function checkBash(command) {
  for (const text of flatten(String(command || ''))) {
    // redirects: allow only "to /dev/null" and fd duplication (2>&1); any other ">" writes a file
    const noSafeRedirects = text.replace(/\d*&?>>?\s*\/dev\/null(?=$|[\s;|&)])/g, ' ').replace(/\d*>&\d+/g, ' ');
    if (noSafeRedirects.includes('>')) deny('перенаправлення виводу у файл (`>` / `>>`).');
    for (const segment of noSafeRedirects.split(/&&|\|\||[;|\n()&]/)) checkSegment(segment);
  }
}

function main() {
  let input;
  try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { return; }
  if (input.agent_type && input.agent_type !== AGENT) return;
  const tool = input.tool_name;
  const ti = input.tool_input || {};
  if (tool === 'Write' || tool === 'Edit') checkFile(ti.file_path);
  else if (tool === 'NotebookEdit') deny('NotebookEdit implementation-planner не потрібен.');
  else if (tool === 'Bash') {
    // A command this check cannot get through (for example nesting deep enough to overflow the stack) is not a
    // reason to let it run: unlike unreadable hook input, this fails closed.
    try { checkBash(ti.command); } catch { deny('не вдалося розібрати команду.'); }
  }
}

try { main(); } catch { /* fail open */ }
process.exit(0);
