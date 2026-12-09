// PreToolUse hook (Bash / PowerShell): no pull request without a passing self-review.
// Blocks (exit 2) `gh pr create`, `gh pr merge`, and pushes / merges into the base branch unless
// <git-dir>/pr-self-review/verdict.json says PASS for exactly the current diff (commits + staged + unstaged + untracked).
// The verdict is written by the pr-self-review skill (.claude/skills/pr-self-review/scripts/verdict.mjs).
// Any other command exits immediately. Fails open on unexpected errors so it can never wedge a session.
// Only commands run by Claude pass through here - a PR opened in the browser or in the user's own terminal is not seen.
import { readFileSync } from 'node:fs';

function deny(msg) {
  process.stderr.write(
    `[pr-self-review gate] Заблоковано: ${msg}\n` +
      'Перед відкриттям або мержем PR потрібне самов\u02BCязне рев\u02BCю локальних змін. Скіл запускається лише вручну: ' +
      'попроси користувача виконати /pr-self-review і дочекайся вердикту PASS. ' +
      'Не обходь блок іншою командою чи інструментом.\n',
  );
  process.exit(2);
}

async function main() {
  let input = {};
  try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { return; }
  if (input.tool_name !== 'Bash' && input.tool_name !== 'PowerShell') return;
  const cmd = String((input.tool_input || {}).command || '');

  const prCommand = /\bgh(\.exe)?\s+pr\s+(create|merge)\b/.exec(cmd);
  const push = /\bgit\b[^|;&\n]*\bpush\b([^|;&\n]*)/.exec(cmd);
  const merge = /\bgit\b[^|;&\n]*\bmerge\b(?![^|;&\n]*--abort)/.test(cmd) && !/\bmerge-base\b/.test(cmd);
  if (!prCommand && !push && !merge) return;

  // heavy part only for the few commands that matter
  const lib = await import('../skills/pr-self-review/scripts/lib.mjs');
  const baseBranch = lib.routing.baseBranch;
  const branch = lib.git(['rev-parse', '--abbrev-ref', 'HEAD']).trim();

  let what = prCommand ? `gh pr ${prCommand[2]}` : null;
  if (!what && push) {
    // explicit target (`origin main`, `HEAD:main`, `refs/heads/main`) or any push while standing on the base branch
    const explicit = new RegExp(`(^|[\\s:/])${baseBranch}(["'\\s]|$)`).test(push[1]);
    if (explicit || branch === baseBranch) what = `git push у ${baseBranch}`;
  }
  if (!what && merge && branch === baseBranch) what = `git merge у ${baseBranch}`;
  if (!what) return;

  const verdict = lib.readState('verdict.json');
  const { mergeBase } = lib.resolveBase(verdict?.base);
  if (lib.isEmptyDiff(mergeBase)) return; // nothing local to review

  if (!verdict) deny(`${what} без рев\u02BCю - вердикту ще немає.`);
  if (lib.computeDiffHash(mergeBase) !== verdict.diffHash) deny(`${what}: зміни відрізняються від тих, що пройшли рев\u02BCю (вердикт застарів).`);
  if (verdict.verdict !== 'PASS') {
    const crit = (verdict.findings || []).filter((f) => f.severity === 'critical').map((f) => `${f.file}:${f.line ?? '-'}`);
    deny(`${what}: останній вердикт ${verdict.verdict}${crit.length ? ` - critical: ${crit.slice(0, 5).join(', ')}` : ''}.`);
  }
}

try { await main(); } catch { /* fail open */ }
process.exit(0);
