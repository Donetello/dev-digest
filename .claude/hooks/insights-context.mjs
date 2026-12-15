// UserPromptSubmit hook: lists the TITLES of the entries in the relevant INSIGHTS.md files, with line numbers, right
// after the user's prompt, so the agent opens the ones that matter BEFORE working. Titles and not the text: the root
// file alone is four times the size limit, so with the text no entry of a module file ever got through.
// Plain stdout (exit 0) is added to Claude's context. Never blocks, never throws: on any problem it prints nothing
// and exits 0. Tests: node --test .claude/hooks/insights-context.test.mjs
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve, relative, sep } from 'node:path';

const MAX_TOTAL = 9500; // docs: hook stdout is capped at 10,000 chars
const MODULES = {
  server: /\b(server|api|fastify|drizzle|migrat\w*|postgres|seed|route[sr]?|repo-intel|polling|db:\w+|sql)\b/i,
  client: /\b(client|next(\.js)?|react|ui|page|component\w*|tailwind|next-intl|i18n|frontend)\b/i,
  'reviewer-core': /\b(reviewer-core|grounding|llm|finding\w*|review engine|prompt\w*|structured output)\b/i,
  e2e: /\b(e2e|agent-browser|flow\.json|end-to-end)\b/i,
  mcp: /\b(mcp|stdio)\b/i,
};

// "- **Title** · 2026-12-10 · confirmed" on line 63 -> "63: Title". The title ends at "** ·", not at the first "**":
// it may hold a glob such as `domain/**`.
function titles(text) {
  return text.split(/\r?\n/).flatMap((line, i) => {
    const m = /^- \*\*(.+?)\*\*(?= ·|\s*$)/.exec(line);
    return m ? [`${i + 1}: ${m[1]}`] : [];
  });
}

function main() {
  let input = {};
  try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { /* no stdin */ }
  const root = resolve(process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd());
  const prompt = String(input.prompt || '');

  const picked = new Set();
  for (const [name, re] of Object.entries(MODULES)) {
    if (re.test(prompt) || prompt.includes(`${name}/`)) picked.add(name);
  }
  // the directory the session is working in also counts
  if (input.cwd) {
    const rel = relative(root, resolve(input.cwd)).split(sep)[0];
    if (rel in MODULES) picked.add(rel);
  }

  // module files first: if the limit is reached, the root file is the one that is cut
  const files = [...[...picked].map((m) => `${m}/INSIGHTS.md`), 'INSIGHTS.md'].filter((f) => existsSync(join(root, f)));
  if (!files.length) return;
  const others = Object.keys(MODULES).filter((m) => !picked.has(m)).map((m) => `${m}/INSIGHTS.md`);

  let out =
    '[engineering-insights] Нижче лише НАЗВИ записів (число — рядок у файлі), а не їхній текст. ПЕРЕД початком роботи відкрий ' +
    'через Read (offset = рядок) записи, що стосуються завдання: глухі кути, повторні помилки, квірки, відкриті питання. ' +
    'Напиши користувачу ОДИН рядок: «Прочитав <файл> — враховую: <1-2 записи>» — лише про записи, які справді відкрив; ' +
    'якщо жоден не стосується завдання — «Переглянув назви записів: нічого релевантного». ' +
    'Наприкінці прокоментуй ті записи, на які спирався: якщо робота їх підтвердила в новому контексті, уточнила, спростувала чи розв’язала питання — ' +
    'додай під записом датований рядок «Update YYYY-MM-DD: …» (оригінал не видаляй). Нічого не змінилось — не коментуй.' +
    (others.length ? ` Якщо завдання зачіпає інший модуль, переглянь його файл сам: ${others.join(', ')}.` : '') +
    '\n';
  const RESERVE = 90; // room for the heading and the "not shown" line of every file still to come
  files.forEach((f, n) => {
    const list = titles(readFileSync(join(root, f), 'utf8'));
    out += `\n### ${f}\n`;
    if (!list.length) {
      out += '(записів немає)\n';
      return;
    }
    const limit = MAX_TOTAL - RESERVE * (files.length - n);
    let shown = 0;
    while (shown < list.length && out.length + list[shown].length + 1 <= limit) out += `${list[shown++]}\n`;
    if (shown < list.length) out += `…ще ${list.length - shown} назв не вмістилось: grep -n "^- " ${f}\n`;
  });
  process.stdout.write(out);
}

try { main(); } catch { /* fail open */ }
