// Step 4: turn reviewer findings into a verdict. The rules live here, not in the orchestrator's judgement.
// Usage: node verdict.mjs < findings.json      (JSON on stdin)
//   { "reviewed": ["react-best-practices#1", ...],          every batch id that was actually reviewed
//     "findings": [{ skill, rule, file, line|null, severity: critical|major|minor, evidence, fix, verified? }] }
// A critical blocks only if it is on an added line of this diff AND verified === true (second-pass confirmed).
// Writes <git-dir>/pr-self-review/verdict.json. Exit 1 = input rejected (nothing written).
import { readFileSync } from 'node:fs';
import { readState, writeState, statePath, computeDiffHash, inRanges, fail } from './lib.mjs';

const manifest = readState('manifest.json');
const plan = readState('plan.json');
if (!manifest || !plan) fail('no manifest/plan - run collect-diff.mjs and route.mjs first');

let input;
try { input = JSON.parse(readFileSync(0, 'utf8')); } catch (e) { fail(`stdin is not valid JSON: ${e.message}`); }
const reviewed = new Set(input.reviewed || []);
const raw = Array.isArray(input.findings) ? input.findings : fail('"findings" must be an array (use [] when there are none)');

const byPath = new Map(manifest.files.map((f) => [f.path, f]));
const SEV = ['minor', 'major', 'critical'];
const problems = [];
const findings = [];

for (const [i, f] of [...raw, ...plan.protectedFindings].entries()) {
  const where = `findings[${i}] (${f.file ?? '?'}:${f.line ?? '-'})`;
  for (const k of ['skill', 'rule', 'file', 'severity', 'evidence']) if (!f[k]) problems.push(`${where}: missing "${k}"`);
  if (f.severity && !SEV.includes(f.severity)) problems.push(`${where}: severity must be one of ${SEV.join('/')}`);
  const file = byPath.get(f.file);
  if (!file) { problems.push(`${where}: file is not part of this diff`); continue; }
  const line = f.line == null ? null : Number(f.line);
  if (line !== null && !Number.isInteger(line)) { problems.push(`${where}: line must be an integer or null`); continue; }
  const inDiff = f.skill === 'do-not-touch' ? true : line === null ? 'AUR'.includes(file.status) : inRanges(file.addedLines, line);
  if (f.severity === 'critical' && inDiff && typeof f.verified !== 'boolean') {
    problems.push(`${where}: critical finding without "verified" - run the verification pass and set verified true/false`);
  }
  let severity = f.severity;
  let note;
  if (severity === 'critical' && !inDiff) { severity = 'major'; note = 'pre-existing code (not on an added line) - does not block'; }
  else if (severity === 'critical' && f.verified === false) { severity = 'major'; note = 'critical not confirmed by the verification pass'; }
  findings.push({ skill: f.skill, rule: f.rule, file: f.file, line, severity, inDiff, evidence: f.evidence, fix: f.fix || '', ...(note ? { note } : {}) });
}
if (problems.length) fail(`input rejected:\n - ${problems.join('\n - ')}`);

// same file + line reported by several skills -> one finding, highest severity wins
const merged = new Map();
for (const f of findings) {
  const key = f.line === null ? `${f.file}\0${f.skill}\0${f.rule}` : `${f.file}\0${f.line}`;
  const prev = merged.get(key);
  if (!prev) { merged.set(key, { ...f, skills: [f.skill] }); continue; }
  if (!prev.skills.includes(f.skill)) prev.skills.push(f.skill);
  if (SEV.indexOf(f.severity) > SEV.indexOf(prev.severity)) merged.set(key, { ...f, skills: prev.skills });
}
const final = [...merged.values()].sort((a, b) => SEV.indexOf(b.severity) - SEV.indexOf(a.severity) || a.file.localeCompare(b.file) || (a.line ?? 0) - (b.line ?? 0));

const notReviewed = plan.batches.map((b) => b.id).filter((id) => !reviewed.has(id));
const stale = computeDiffHash(manifest.mergeBase) !== manifest.diffHash;
const blocking = final.filter((f) => f.severity === 'critical');
const verdict = stale ? 'STALE' : blocking.length ? 'BLOCKED' : notReviewed.length ? 'INCOMPLETE' : 'PASS';
const counts = Object.fromEntries(SEV.map((s) => [s, final.filter((f) => f.severity === s).length]));

writeState('verdict.json', {
  verdict, base: manifest.base, mergeBase: manifest.mergeBase, head: manifest.head, branch: manifest.branch,
  diffHash: manifest.diffHash, counts, notReviewed, at: new Date().toISOString(), findings: final,
});

console.log(JSON.stringify({
  verdict,
  meaning: {
    PASS: 'no confirmed critical findings on changed lines',
    BLOCKED: 'confirmed critical finding(s) on changed lines - the PR must not be opened or merged',
    INCOMPLETE: 'some planned batches were not reviewed - review them and run verdict.mjs again',
    STALE: 'the working tree changed during the review - start again from collect-diff.mjs',
  }[verdict],
  counts,
  blocking: blocking.map((f) => `${f.file}:${f.line ?? '-'} [${f.skills.join('+')}] ${f.rule}`),
  downgraded: final.filter((f) => f.note).map((f) => `${f.file}:${f.line ?? '-'} - ${f.note}`),
  notReviewed,
  uncoveredFiles: plan.uncovered,
  unmappedSkills: plan.unmappedSkills,
  missingSkills: plan.missingSkills,
  verdictFile: statePath('verdict.json'),
}, null, 1));
