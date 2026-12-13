// PreToolUse hook for the subagents `test-writer`, `doc-writer`, `spec-creator`, `architecture-reviewer` and
// `plan-verifier`. Wired in the frontmatter of each .claude/agents/<name>.md (matcher "Write|Edit|MultiEdit|NotebookEdit|Bash|PowerShell")
// with the policy name as the second argument:  node .claude/hooks/agent-guard.mjs <policy>
// One guard, one policy per agent (POLICIES below). Blocks (exit 2, reason on stderr) everything a policy does not allow:
//   Write / Edit / MultiEdit : test-writer - test files only; doc-writer - Markdown under docs/ only;
//                              spec-creator - <specs folder>/<feature>/spec.md and ui.md only, and only while the
//                              spec is a draft; the two reviewers - nothing at all (a second layer under their
//                              frontmatter).
//   Bash                     : allowlist. A command passes only if its name is a known view-only command, read-only
//                              git, a tool version, or one of the check / test commands the policy lists, and its
//                              arguments cannot turn it into a writer, a watcher or a launcher. Everything else is
//                              blocked, including every program called by path and every name that is not listed.
//                              A script run (tests, lint, typecheck, the two check scripts, node --test) is also tied
//                              to a folder, because it executes what that folder says: `npm test` in e2e/ drives a
//                              browser against a live stack, server/clones/ holds other people's repositories. The
//                              guard starts from `cwd` of the hook input and follows `cd` through the command text;
//                              where the text does not settle the folder, the run is blocked.
//   NotebookEdit, PowerShell : always blocked.
// This is a check of the command text and of the path text, not a sandbox: sufficiently indirect shell can still fool
// it, a symlink or junction is not resolved, and the allowed tools themselves run code (vitest runs the tests,
// `node --test` runs the test file). The agent prompt is the first line of defence.
// Which policy applies: process.argv[2], otherwise `agent_type` from the hook input. No policy or an unknown one
// blocks the call (fail closed, "guard misconfigured"). If the input carries `agent_type` and it is not the policy
// name, the hook does nothing, so wiring it globally by mistake cannot block other agents.
// Fails open on unreadable input, like the other hooks here (when testing, make sure stdin is non-empty JSON - an
// empty input passes); a command or a path the check itself cannot get through fails closed.
// The shell parsing (flatten, checkSegment, checkGit) is a copy of .claude/hooks/planner-write-guard.mjs: that file
// runs main() on import, so it cannot be imported. Keep the two in step.
// The hook writes nothing and opens no connection; its only child process is `git ls-files` (create-only paths).
// Tests: node --test .claude/hooks/agent-guard.test.mjs
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

// ---------- policies ----------
// write: null - the agent changes no file. Otherwise, for a path relative to the repository root (with "/"):
//   deny       - never, checked first. These ignore case: on Windows and macOS "Vendor/" is the same folder.
//   allow      - may be created and changed. Case-sensitive: a differently spelled path is refused (the safe side).
//   createOnly - may be written while the file is new: it does not exist yet, or git does not track it.
//   draftOnly  - the spec lifecycle, on top of `allow`: see checkDraft.
// bash: the command groups allowed on top of the view-only set shared by every policy (see checkSegment).
// may: one sentence for the block message - what this agent is allowed to do.
const POLICIES = {
  'test-writer': {
    write: {
      deny: [
        /^client\/src\/vendor\//i, // vendored code, tests included
        /^client\/src\/test\/setup\.ts$/i,
        /(^|\/)vitest\.config\.[^/]+$/i,
        /(^|\/)package\.json$/i,
      ],
      allow: [
        /^client\/src\/.+\.test\.tsx?$/, // beside the component / helper / hook
        /^server\/test\/[^/]+\.test\.ts$/, // flat: unit *.test.ts and integration *.it.test.ts
        /^reviewer-core\/test\/[^/]+\.test\.ts$/,
        /^mcp\/test\/[^/]+\.test\.ts$/,
      ],
      createOnly: [
        /^client\/src\/test\/[^/]+\.tsx?$/, // shared fixtures and helpers: other tests depend on the tracked ones
        /^server\/test\/helpers\/[^/]+\.ts$/,
        /^reviewer-core\/test\/helpers\/[^/]+\.ts$/,
        /^mcp\/test\/helpers\/[^/]+\.ts$/,
      ],
    },
    bash: new Set(['checks', 'lint', 'tests', 'docker-info']),
    may:
      'Test-writer пише лише тестові файли: client/src/**/*.test.ts(x) (не vendor), server/test/*.test.ts, ' +
      'reviewer-core/test/*.test.ts, mcp/test/*.test.ts і нові файли у client/src/test, server/test/helpers, ' +
      'reviewer-core/test/helpers, mcp/test/helpers; ' +
      'у Bash - перегляд, тести, typecheck і lint пакета (cd <pkg> && <cmd>), check-layers / check-shared-sync, docker info.',
  },
  'doc-writer': {
    write: {
      deny: [
        /^docs\/skills\//i, // product skill bodies; a server test reads them as fixtures
        /^docs\/agent-prompts\/[^/]+-reviewer\.md$/i, // mirror of the seeded reviewer prompts
        /(^|\/)(CLAUDE|INSIGHTS|INSIGHTS-archive)\.md$/i,
      ],
      allow: [/^docs\/.+\.md$/, /^(server|client|reviewer-core|e2e)\/docs\/.+\.md$/],
      createOnly: [],
    },
    bash: new Set(),
    may:
      'Doc-writer пише лише *.md у docs/ і <пакет>/docs/ (крім docs/skills/, docs/agent-prompts/*-reviewer.md, ' +
      'CLAUDE.md, INSIGHTS.md); у Bash - лише перегляд (git log/show/diff/status, ls, find, cat/head/tail/grep).',
  },
  'spec-creator': {
    write: {
      deny: [],
      // e2e/specs/ holds executable flows, not specs. One folder per feature, kebab-case, two fixed file names.
      allow: [/^(?:(?:server|client|reviewer-core|mcp)\/)?specs\/[a-z0-9]+(?:-[a-z0-9]+)*\/(?:spec|ui)\.md$/],
      createOnly: [],
      draftOnly: true,
    },
    bash: new Set(),
    may:
      'Spec-creator пише лише specs/<feature>/spec.md та ui.md (<feature> у kebab-case) у корені або в server / client / ' +
      'reviewer-core / mcp, поки специфікація має «Status: draft»; у Bash - лише перегляд ' +
      '(git log/show/diff/status, ls, find, cat/head/tail/grep).',
  },
  'architecture-reviewer': {
    write: null,
    bash: new Set(['checks', 'lint']),
    may:
      'Architecture-reviewer не змінює файли; у Bash - перегляд, check-layers / check-shared-sync, pnpm lint, ' +
      'pnpm exec eslint, pnpm typecheck / npm run typecheck.',
  },
  'plan-verifier': {
    write: null,
    bash: new Set(['checks', 'lint', 'tests', 'node-test', 'docker-info']),
    may:
      'Plan-verifier не змінює файли; у Bash - перегляд, тести, typecheck і lint пакета, check-layers / ' +
      'check-shared-sync, node --test <файл>.test.mjs, docker info.',
  },
};

let policyName = '?';
let policy = null;

function deny(msg) {
  process.stderr.write(
    `[agent guard: ${policyName}] Заблоковано: ${msg}\n` +
      (policy ? `${policy.may} ` : '') +
      'Не обходь блок іншою командою; якщо без цього завдання неможливе - напиши про це у звіті.\n',
  );
  process.exit(2);
}
const can = (group) => policy.bash.has(group);

// ---------- Write / Edit / MultiEdit ----------
// True unless git says the path is not tracked. The pathspec ignores case, so "PG.ts" finds the tracked "pg.ts" on a
// case-insensitive file system, and is literal, so "[" or "*" in a name is not a pattern. `git ls-files
// --error-unmatch` exits 1 for an untracked path; any other outcome (git missing, not a repository, timeout) counts
// as tracked, so a failure never becomes a permission. No shell: the path is one argument of its own.
function isTracked(rel) {
  const r = spawnSync('git', ['ls-files', '--error-unmatch', '--', `:(icase,literal)${rel}`], {
    cwd: ROOT,
    stdio: 'ignore',
    timeout: 20000,
    windowsHide: true,
  });
  return r.error !== undefined || r.status !== 1;
}

// The status of a spec: the only "Status:" line above the first "## " heading. null when there is none or more than one.
function specStatus(text) {
  const header = text.replace(/\r\n/g, '\n').split(/^## /m)[0];
  const found = [...header.matchAll(/^Status:[ \t]*(.*?)[ \t]*$/gm)];
  return found.length === 1 ? found[0][1] : null;
}

// The file as it will be after the call. Edits are replayed on the current text, so that a cut such as "draft" ->
// "approved" is judged by its result. An old_string that is not there literally is refused: the tool might still match
// it in some looser way, and then the result would differ from the one checked here.
function resultText(toolName, ti, current) {
  const lf = (s) => String(s ?? '').replace(/\r\n/g, '\n');
  if (toolName === 'Write') return lf(ti.content);
  let text = lf(current);
  for (const e of toolName === 'MultiEdit' ? ti.edits || [] : [ti]) {
    const from = lf(e.old_string);
    if (!text.includes(from)) deny('old_string не знайдено у файлі дослівно: перечитай файл і повтори правку.');
    text = e.replace_all && from ? text.split(from).join(lf(e.new_string)) : text.replace(from, () => lf(e.new_string));
  }
  return text;
}

// A spec is the agent's file only while it is a draft: approval is the owner's decision, and what was approved is not
// rewritten afterwards. So the spec must say "Status: draft" both before the call (if it exists) and after it. ui.md
// has no status of its own and follows the spec beside it, which therefore comes first. A spec without a status line
// was written before this rule and is not the agent's either.
function checkDraft(toolName, abs, rel, ti) {
  const spec = resolve(dirname(abs), 'spec.md');
  const current = existsSync(spec) ? readFileSync(spec, 'utf8') : null;
  if (current !== null && specStatus(current) !== 'draft') {
    deny(`${toolName} у «${rel}»: специфікація поруч уже не чернетка (затверджена, реалізована або написана до появи статусів). Зміну рішення описує нова специфікація в новій теці, з «Supersedes:».`);
  }
  if (abs !== spec) {
    if (current === null) deny(`${toolName} у «${rel}»: спершу напиши spec.md поруч.`);
    return;
  }
  if (specStatus(resultText(toolName, ti, current)) !== 'draft') {
    deny(`${toolName} у «${rel}»: у шапці spec.md має лишитися рівно один рядок «Status: draft». Інший статус ставить власник.`);
  }
}

function checkFile(toolName, ti) {
  const filePath = ti.file_path;
  const abs = resolve(ROOT, String(filePath || ''));
  const rel = relative(ROOT, abs).replace(/\\/g, '/');
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) deny(`запис поза репозиторієм: «${filePath}».`);
  const rules = policy.write;
  if (!rules) deny(`${toolName} у «${rel}»: цей агент не змінює файли.`);
  // Spellings that reach another file than the text says: an NTFS stream ("a.ts:b"), a trailing dot or space of a
  // path segment (Windows drops them), an 8.3 short name ("AGENT-~1"), wildcard characters.
  if (/[:*?"<>|~]|[. ](\/|$)/.test(rel)) deny(`${toolName} у «${rel}»: незвичний запис шляху.`);
  if (rules.deny.some((re) => re.test(rel))) deny(`${toolName} у «${rel}»: цей шлях закритий для агента.`);
  if (rules.allow.some((re) => re.test(rel))) {
    if (rules.draftOnly) checkDraft(toolName, abs, rel, ti);
    return;
  }
  if (rules.createOnly.some((re) => re.test(rel))) {
    if (!existsSync(abs) || !isTracked(rel)) return;
    deny(`${toolName} у «${rel}»: наявний спільний файл (його відстежує git) змінювати не можна - лише створити новий.`);
  }
  deny(`${toolName} у «${rel}»: шлях не входить до дозволених.`);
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

// The view-only set shared by every policy: the first row of the "Bash allowlist" table in
// specs/agents-set/plan.md, the same names as VIEW_COMMANDS in planner-write-guard.mjs. A name counts only when it
// is bare (or /usr/bin/<name>, /bin/<name>): "./ls" is not ls.
const VIEW_COMMANDS = new Set([
  'cd', 'pwd', 'ls', 'wc', 'cat', 'head', 'tail', 'grep', 'rg', 'diff', 'sort', 'uniq', 'cut', 'echo', 'printf', 'true',
  'which', 'basename', 'dirname', 'realpath', 'stat', 'file', 'du', 'find',
]);
const SHELL_TESTS = new Set(['test', '[', '[[', 'false']);
const PACKAGE_MANAGERS = new Set(['npm', 'pnpm']);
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
const READONLY_SCRIPTS = ['scripts/check-shared-sync.mjs', '.claude/skills/onion-architecture/scripts/check-layers.mjs'];

// ---------- where a command runs ----------
// The absolute folder the segment being checked runs in, or null when the command text does not settle it. Set by
// checkBash, read by the checks of script runs.
let here = null;
// Folders, relative to the repository root, where a package-manager script run is allowed. Exact names: a folder
// inside a package may have a package.json of its own (server/clones/<repo>), and e2e's `npm test` is the browser run.
// mcp: `npm test` = hermetic vitest (pretest builds dist/), `npm run typecheck`.
const RUN_FOLDERS = {
  tests: ['client', 'server', 'reviewer-core', 'mcp'],
  lint: ['client', 'server', 'reviewer-core', 'e2e', 'mcp'], // e2e has only `npm run typecheck` (tsc --noEmit)
};
// Git Bash writes a drive as "/d/..."; node on Windows would read that as a folder "d" on the current drive.
const fromShellPath = (p) => (process.platform === 'win32' ? p.replace(/^\/([A-Za-z])\//, '$1:/') : p);
// `p` as seen from `here`, relative to the repository root (with "/"; '' is the root itself). null when `here` is
// unknown or the path leaves the repository.
function repoPath(p) {
  if (here === null) return null;
  const rel = relative(ROOT, resolve(here, fromShellPath(p))).replace(/\\/g, '/');
  return rel.startsWith('..') || isAbsolute(rel) ? null : rel;
}
// The folder after `cd <args>`, or null when the text does not say where that is: no argument (home), an option,
// "-", a variable, "~", a pattern, or a relative name while CDPATH is set (bash then looks there first).
function cdTarget(args) {
  if (here === null || args.length !== 1) return null;
  const to = args[0];
  if (to.startsWith('-') || /[$~*?[\]{}]/.test(to)) return null;
  if (process.env.CDPATH && !/^\.{0,2}\//.test(to)) return null;
  return resolve(here, fromShellPath(to));
}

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

// Arguments that no allowed eslint / vitest / npm-script run may carry: they write files (baselines, snapshots,
// fixes, caches, reports, coverage), keep the process alive (watch) or open a server or a debugger port.
const WRITING_ARG = /^--(update|fix|cache|write|out|coverage|watch)/;
const LAUNCHING_ARG = /^--(ui|open|api|inspect|browser|standalone)/;
const SHORT_WRITING_ARG = /^-[A-Za-z]*[uow]/; // -u (update), -o (output file), -w (watch), also inside a cluster
function checkToolArgs(args, shown) {
  const bad = args.find((a) => WRITING_ARG.test(a) || LAUNCHING_ARG.test(a) || SHORT_WRITING_ARG.test(a));
  if (bad) deny(`«${shown}»: аргумент «${bad}» пише файли, вмикає watch-режим або запускає сервер.`);
}

function checkNode(args, shown) {
  if (args.length === 1 && /^(-v|--version)$/.test(args[0])) return;
  // The two scripts of this repository, by the file the path really reaches from the folder the command runs in: a
  // file with the same name elsewhere (server/clones/<repo>/scripts/...) is another program. They take no options
  // except --update-baseline (writes) and, for check-layers, --all.
  if (args.length && READONLY_SCRIPTS.includes(repoPath(args[0])) && args.slice(1).every((a) => a === '--all')) {
    if (can('checks')) return;
    deny(`«${shown}»: перевірки check-shared-sync / check-layers цьому агенту не дозволені.`);
  }
  // exactly "node --test <file>", and only a test file: --test would run any other script as if it were a test
  if (args[0] === '--test' && args.length === 2 && /^[^-].*\.test\.(mjs|cjs|js)$/.test(args[1])) {
    if (!can('node-test')) deny(`«${shown}»: node --test цьому агенту не дозволено.`);
    const file = repoPath(args[1]);
    // not other people's code; a spelling Windows resolves to another name (see checkFile) would get past the pattern
    if (file === null || /(^|\/)(node_modules|clones)\//i.test(file) || /[:*?"<>|~]|[. ](\/|$)/.test(file)) {
      deny(`«${shown}»: node --test запускає лише тестовий файл цього репозиторію - не з node_modules, не з server/clones, і шлях має бути видно з тексту команди.`);
    }
    return;
  }
  deny(`«${shown}»: node дозволено лише для версії, перевірок check-shared-sync / check-layers цього репозиторію без --update-baseline і (plan-verifier) node --test <файл>.test.mjs.`);
}

// pnpm / npm: the version and listing forms for everyone, then exactly the script and tool runs of the table.
// Global options in front of the subcommand (pnpm --dir, -C, --filter) are not accepted: run as `cd <pkg> && <cmd>`.
function checkPackageManager(cmd, args, shown) {
  const [sub, ...rest] = args;
  if (/^(-v|--version|ls|list|why)$/.test(sub || '')) return;
  let group;
  let toolArgs = rest;
  let bare = false; // the form takes no further arguments
  if (cmd === 'pnpm' && (sub === 'lint' || sub === 'typecheck')) {
    group = 'lint';
    bare = true;
  } else if (cmd === 'npm' && sub === 'run' && rest[0] === 'typecheck') {
    group = 'lint';
    bare = true;
    toolArgs = rest.slice(1);
  } else if (sub === 'test') {
    group = 'tests';
  } else if (cmd === 'pnpm' && sub === 'exec' && rest[0] === 'eslint') {
    group = 'lint';
    toolArgs = rest.slice(1);
  } else if (cmd === 'pnpm' && (sub === 'vitest' || (sub === 'exec' && rest[0] === 'vitest'))) {
    group = 'tests';
    toolArgs = sub === 'exec' ? rest.slice(1) : rest;
    if (toolArgs[0] !== 'run') deny(`«${shown}»: vitest без «run» - це watch-режим. Запускай «vitest run …».`);
    toolArgs = toolArgs.slice(1);
  } else {
    deny(`«${shown}»: ${cmd} дозволено лише для -v / ls / why і для тестів, typecheck та lint у формах «pnpm test», «pnpm exec vitest run», «npm test», «pnpm typecheck», «npm run typecheck», «pnpm lint», «pnpm exec eslint». Пакети не встановлюються.`);
  }
  if (!can(group)) deny(`«${shown}»: ${group === 'tests' ? 'запуск тестів' : 'lint і typecheck'} цьому агенту не дозволено.`);
  if (bare && toolArgs.length) deny(`«${shown}»: ця команда запускається без додаткових аргументів.`);
  checkToolArgs(toolArgs, shown);
  const at = repoPath('.');
  if (!RUN_FOLDERS[group].includes(at)) {
    deny(
      `«${shown}»: ${group === 'tests' ? 'тести запускаються' : 'lint і typecheck запускаються'} лише з теки пакета ` +
        `(${RUN_FOLDERS[group].join(', ')}), у формі «cd <пакет> && <команда>». ` +
        (here === null
          ? 'З тексту команди не видно, у якій теці вона виконається.'
          : `Зараз це ${at === null ? `«${here}»` : at ? `«${at}»` : 'корінь репозиторію'}.`),
    );
  }
}

function checkSegment(segment) {
  let words = segment.trim().split(/\s+/).filter(Boolean);
  const assignments = [];
  let viaXargs = false;
  let plain = true; // nothing stood in front of the command name
  // drop leading keywords, wrappers and VAR=value assignments; unwrap xargs
  while (words.length) {
    const w = words[0];
    if (w === 'for' && words[2] === 'in') return; // "for x in a b": a list of words, the body is its own segment
    if (w === 'command' && /^-[vV]$/.test(words[1] || '')) return; // "command -v name" only prints where name is
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w)) { assignments.push(w); words = words.slice(1); plain = false; continue; }
    if (KEYWORDS.has(w) || WRAPPERS.has(w)) { words = words.slice(1); plain = false; continue; }
    if (w === 'xargs') {
      viaXargs = true;
      plain = false;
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
  if (/[\\/]/.test(bare)) deny(`«${shown}»: запуск програми за шляхом. Дозволені лише команди зі списку, за іменем.`);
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
    return checkNode(args, shown);
  }
  if (PACKAGE_MANAGERS.has(cmd)) {
    literalArgs();
    return checkPackageManager(cmd, args, shown);
  }
  if (cmd === 'docker') {
    literalArgs();
    if (can('docker-info') && args.length === 1 && args[0] === 'info') return;
    deny(`«${shown}»: docker дозволено лише у формі «docker info» (і не кожному агенту).`);
  }
  if (SHELL_TESTS.has(cmd)) return;
  if (!VIEW_COMMANDS.has(cmd)) deny(`«${shown}»: «${cmd}» не входить до дозволених команд.`);
  const argCheck = ARG_CHECKS[cmd];
  if (argCheck) {
    literalArgs();
    const problem = argCheck(args);
    if (problem) deny(`«${shown}»: ${problem}.`);
  }
  // a `cd` is reported to checkBash, which keeps track of the folder; `plain` is false when a keyword, a wrapper, an
  // assignment or xargs stood in front (`then cd x`, `command cd x`): such a `cd` may not run in this shell at all
  if (cmd === 'cd') return { args, plain };
}

// Checks every segment of the command and, on the way, keeps `here` - the folder the next segment runs in. Only a
// `cd` that certainly runs in this shell settles it: one at the start of the command, after ";" or a newline, or
// first inside "( )". A `cd` after "&&" holds for the rest of that && chain and no further (it may not have run). A
// `cd` after "||", inside a pipeline, behind a keyword or a wrapper, or with a target the text does not show leaves
// the folder unknown. So do a background job (the order is open), a here-document (its lines are text, not commands)
// and the body of a command substitution (it runs wherever the outer command is at that moment).
function checkBash(command, base) {
  flatten(String(command || '')).forEach((text, n) => {
    // redirects: allow only "to /dev/null" and fd duplication (2>&1); any other ">" writes a file
    const noSafeRedirects = text.replace(/\d*&?>>?\s*\/dev\/null(?=$|[\s;|&)])/g, ' ').replace(/\d*>&\d+/g, ' ');
    if (noSafeRedirects.includes('>')) deny('перенаправлення виводу у файл (`>` / `>>`).');
    const parts = noSafeRedirects.split(/(&&|\|\||[;|\n()&])/); // segments at even indexes, separators at odd ones
    here = n === 0 && !parts.includes('&') && !noSafeRedirects.includes('<<') ? base : null;
    let chainOnly = false; // `here` comes from a `cd` after "&&"
    const outer = []; // what to return to at ")"
    for (let k = 0; k < parts.length; k += 1) {
      const part = parts[k];
      if (k % 2) {
        if (part === '(') outer.push([here, chainOnly]);
        else if (part === ')') [here, chainOnly] = outer.pop() ?? [null, false];
        else if (chainOnly && part !== '&&' && part !== '|') { here = null; chainOnly = false; }
        continue;
      }
      const cd = checkSegment(part);
      if (!cd) continue;
      const before = parts[k - 1];
      const certain = before === undefined || before === ';' || before === '\n' || before === '(';
      const counts = cd.plain && parts[k + 1] !== '|' && (certain || before === '&&');
      here = counts ? cdTarget(cd.args) : null;
      chainOnly = counts && !certain;
    }
  });
}

const GUARDED_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Bash', 'PowerShell']);

function main() {
  let input;
  try { input = JSON.parse(readFileSync(0, 'utf8')); } catch { return; } // fail open: empty or broken input
  if (!input || typeof input !== 'object') return;
  const tool = input.tool_name;
  if (!GUARDED_TOOLS.has(tool)) return;
  const agentType = typeof input.agent_type === 'string' ? input.agent_type : '';
  const name = process.argv[2] || agentType;
  if (!name || !Object.hasOwn(POLICIES, name)) {
    deny(
      `guard misconfigured: політика «${name || '(не задано)'}» невідома. Очікується одна з: ${Object.keys(POLICIES).join(', ')} - ` +
        'другим аргументом hook у frontmatter агента або як agent_type у вході.',
    );
  }
  if (agentType && agentType !== name) return; // another agent: not this guard's business
  policyName = name;
  policy = POLICIES[name];
  const ti = input.tool_input || {};
  // A path or a command this check cannot get through (for example nesting deep enough to overflow the stack) is
  // not a reason to let it run: unlike unreadable hook input, this fails closed.
  if (tool === 'Write' || tool === 'Edit' || tool === 'MultiEdit') {
    try { checkFile(tool, ti); } catch { deny('не вдалося перевірити шлях.'); }
  } else if (tool === 'NotebookEdit') deny('NotebookEdit цьому агенту не потрібен.');
  else if (tool === 'PowerShell') deny('PowerShell не дозволено: використовуй Bash із дозволеними командами.');
  else if (tool === 'Bash') {
    // where the command starts: `cwd` of the hook input, otherwise the folder the hook process was started in
    const base = typeof input.cwd === 'string' && input.cwd ? resolve(input.cwd) : process.cwd();
    try { checkBash(ti.command, base); } catch { deny('не вдалося розібрати команду.'); }
  }
}

try { main(); } catch { /* fail open */ }
process.exit(0);
