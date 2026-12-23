import type { IntentConfidence, IntentSource, IntentSourceKind, SmartDiffRole } from '@devdigest/shared';
import type { PromptIntent } from '@devdigest/reviewer-core';
import { SMART_DIFF_FALLBACK_ROLE, SMART_DIFF_ROLE_ORDER, SMART_DIFF_RULES } from './domain/smart-diff-rules.js';

/**
 * Domain of the reviews module's use cases (the intent layer, Smart Diff):
 * entity types and the few pure rules around them. No I/O.
 */

/** A finding with what the Learn use case needs of its PR and run. Severity and co. are free text in the DB. */
export interface LearnableFinding {
  id: string;
  reviewId: string;
  severity: string;
  category: string;
  title: string;
  file: string;
  startLine: number;
  endLine: number;
  rationale: string;
  suggestion: string | null;
  confidence: number;
  kind: string;
  trifectaComponents: string[] | null;
  acceptedAt: Date | null;
  dismissedAt: Date | null;
  prNumber: number;
  repoId: string;
  /** The name at the start of the run, else the agent's current one; null when both are gone. */
  agentName: string | null;
}

/** What the Learn use case answers. */
export interface LearnedFinding {
  finding: LearnableFinding;
  memoryId: string;
}

/** What a learning keeps about the finding it was made from (`memory.sources`). */
export interface LearningSource {
  pr: number;
  context: string;
  finding_id: string;
  file: string;
  start_line: number;
  end_line: number;
  agent_name: string | null;
}

export interface Learning {
  content: string;
  confidence: number;
  source: LearningSource;
}

/** The finding's own texts, unchanged, joined by a blank line. */
export function learningOf(finding: LearnableFinding): Learning {
  const { file, startLine, endLine, agentName } = finding;
  const place = `${file}:${startLine}-${endLine}`;
  return {
    content: [finding.title, finding.rationale, finding.suggestion].filter(Boolean).join('\n\n'),
    confidence: finding.confidence,
    source: {
      pr: finding.prNumber,
      context: agentName ? `${place} · ${agentName}` : place,
      finding_id: finding.id,
      file,
      start_line: startLine,
      end_line: endLine,
      agent_name: agentName,
    },
  };
}

/** A derived intent as it is stored and served. */
export interface StoredIntent {
  prId: string;
  intent: string;
  inScope: string[];
  outOfScope: string[];
  confidence: IntentConfidence;
  sources: IntentSource[];
  /** Provenance; null for rows saved before the intent layer existed. */
  provider: string | null;
  model: string | null;
  headSha: string | null;
  inputHash: string | null;
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
  updatedAt: Date;
}

/** What the use case hands the repository to save. */
export type NewStoredIntent = Omit<StoredIntent, 'prId' | 'updatedAt'>;

/** The pull request as the intent step needs it. */
export interface PullForIntent {
  id: string;
  number: number;
  title: string;
  body: string | null;
  branch: string;
  headSha: string;
  repo: { owner: string; name: string; clonePath: string | null };
}

/** Why the intent step produced nothing. A code only: never text from a source or from a model. */
export type IntentFailure = 'no_model_key' | 'model_error' | 'persist_failed' | 'unexpected';

/** Largest document read from the repository for the intent step. */
export const MAX_DOC_BYTES = 256 * 1024;

/**
 * True when the PR head moved after the intent was derived. An intent whose
 * head is unknown (derived before the layer recorded it) counts as stale.
 */
export function isStale(stored: StoredIntent, headSha: string): boolean {
  return stored.headSha !== headSha;
}

/** The review prompt's view of a stored intent: the kinds of sources actually read, each once. */
export function toPromptIntent(stored: StoredIntent): PromptIntent {
  const derivedFrom: IntentSourceKind[] = [];
  for (const s of stored.sources) {
    if (s.status === 'read' && !derivedFrom.includes(s.kind)) derivedFrom.push(s.kind);
  }
  return {
    intent: stored.intent,
    in_scope: stored.inScope,
    out_of_scope: stored.outOfScope,
    confidence: stored.confidence,
    derivedFrom,
  };
}

const NEW_FILE_HUNK = /^@@ -0,0 \+1(?:,\d+)? @@/;

/**
 * The text of a file from the patch that ADDS it (`@@ -0,0 +1,N @@`, every body
 * line `+…`). Any other patch (an edit, a deletion, a rename) has no whole-file
 * content and gives null.
 */
export function contentFromAddedPatch(patch: string | null): string | null {
  if (!patch) return null;
  const lines = patch.split(/\r?\n/);
  if (!NEW_FILE_HUNK.test(lines[0] ?? '')) return null;
  const out: string[] = [];
  for (const line of lines.slice(1)) {
    if (line.startsWith('+')) out.push(line.slice(1));
    else if (line.startsWith('\\')) continue; // "\ No newline at end of file"
    else if (line === '') continue; // trailing newline of the patch text
    else return null;
  }
  return out.join('\n');
}

// ---- Run result -----------------------------------------------------------

export type RunStatus = 'running' | 'done' | 'failed' | 'cancelled' | 'unknown';

/** agent_runs.status is free text: the four known values pass, null and anything else become 'unknown'. */
export function toRunStatus(raw: string | null): RunStatus {
  return raw === 'running' || raw === 'done' || raw === 'failed' || raw === 'cancelled' ? raw : 'unknown';
}

/** One agent run with its agent name, PR number and repo; PR/agent fields are null when those rows are gone. */
export interface RunRecord {
  id: string;
  prId: string | null;
  prNumber: number | null;
  repoFullName: string | null;
  agentId: string | null;
  agentName: string | null;
  status: string | null;
  error: string | null;
  ranAt: Date;
  durationMs: number | null;
}

export interface RunReviewFinding {
  id: string;
  severity: string;
  category: string;
  title: string;
  file: string;
  startLine: number;
  endLine: number;
  rationale: string;
  suggestion: string | null;
  confidence: number;
  dismissed: boolean;
}

export interface RunReviewRecord {
  id: string;
  verdict: string | null;
  summary: string | null;
  score: number | null;
  createdAt: Date;
  findings: RunReviewFinding[];
}

export interface RunResult {
  run: Omit<RunRecord, 'status'> & { status: RunStatus };
  review: RunReviewRecord | null;
}

/** Normalises the status and keeps the newest review (by createdAt), or null. */
export function buildRunResult(run: RunRecord, reviews: RunReviewRecord[]): RunResult {
  let newest: RunReviewRecord | null = null;
  for (const r of reviews) {
    if (newest === null || r.createdAt.getTime() > newest.createdAt.getTime()) newest = r;
  }
  return { run: { ...run, status: toRunStatus(run.status) }, review: newest };
}

// ---- Smart Diff -----------------------------------------------------------

/**
 * One glob → an anchored RegExp. Patterns are constants of this module, never
 * data: a path is only ever the subject of a match, so there is no ReDoS from
 * input. Only `*`, `**` and literal characters are supported.
 */
function compileGlob(pattern: string): RegExp {
  let re = '';
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i]!;
    if (ch === '*') {
      if (pattern[i + 1] === '*') {
        if (pattern[i + 2] === '/') {
          re += '(?:[^/]+/)*'; // zero or more directories
          i += 2;
        } else {
          re += '[\\s\\S]*';
          i += 1;
        }
      } else {
        re += '[^/]*';
      }
    } else if (ch === '/' && pattern.startsWith('/**', i) && i + 3 === pattern.length) {
      re += '/[\\s\\S]+'; // trailing `/**`: anything inside
      i += 2;
    } else {
      re += ch.replace(/[.+?^${}()|[\]\\/]/g, '\\$&');
    }
  }
  return new RegExp(`^${re}$`);
}

interface CompiledRule {
  role: SmartDiffRole;
  /** Patterns without '/' match the file name; the others match the whole path. */
  matchers: { onBasename: boolean; re: RegExp }[];
}

const COMPILED_RULES: readonly CompiledRule[] = SMART_DIFF_RULES.map((rule) => ({
  role: rule.role,
  matchers: rule.patterns.map((p) => ({ onBasename: !p.includes('/'), re: compileGlob(p) })),
}));

/** The role of a changed file, by path only. The first matching rule wins; nothing matches → core. */
export function classifyFile(path: string): SmartDiffRole {
  const basename = path.slice(path.lastIndexOf('/') + 1);
  for (const rule of COMPILED_RULES) {
    if (rule.matchers.some((m) => m.re.test(m.onBasename ? basename : path))) return rule.role;
  }
  return SMART_DIFF_FALLBACK_ROLE;
}

export interface SmartDiffSourceFile {
  path: string;
  additions: number;
  deletions: number;
}

/** One review of the PR with the line anchors of its findings. */
export interface ReviewFindingRefs {
  reviewId: string;
  agentId: string | null;
  findings: { file: string; startLine: number; dismissed: boolean }[];
}

export interface FindingRef {
  file: string;
  startLine: number;
}

export interface SmartDiffFileView {
  path: string;
  additions: number;
  deletions: number;
  findingLines: number[];
}

export interface SmartDiffView {
  groups: { role: SmartDiffRole; files: SmartDiffFileView[] }[];
  split: { tooBig: false; totalLines: number };
}

/**
 * Reviews newest-first → the non-dismissed findings of each agent's newest
 * review (key: agentId, or the review itself when it has none). Mirrors the
 * client's `latestFindingsPerAgent`; change both together.
 */
export function latestFindingRefs(reviews: ReviewFindingRefs[]): FindingRef[] {
  const seen = new Set<string>();
  const out: FindingRef[] = [];
  for (const review of reviews) {
    const key = review.agentId ?? review.reviewId;
    if (seen.has(key)) continue;
    seen.add(key);
    for (const f of review.findings) {
      if (!f.dismissed) out.push({ file: f.file, startLine: f.startLine });
    }
  }
  return out;
}

/**
 * Groups the PR's files by role in display order (empty groups are left out);
 * files keep the input order. A file's `findingLines` are the distinct start
 * lines of the findings on its path, ascending; findings on paths that are not
 * among the files are ignored.
 */
export function buildSmartDiff(files: SmartDiffSourceFile[], findings: FindingRef[]): SmartDiffView {
  const linesByPath = new Map<string, Set<number>>();
  for (const f of findings) {
    const set = linesByPath.get(f.file) ?? new Set<number>();
    set.add(f.startLine);
    linesByPath.set(f.file, set);
  }
  const byRole = new Map<SmartDiffRole, SmartDiffFileView[]>();
  let totalLines = 0;
  for (const file of files) {
    totalLines += file.additions + file.deletions;
    const role = classifyFile(file.path);
    const list = byRole.get(role) ?? [];
    list.push({
      path: file.path,
      additions: file.additions,
      deletions: file.deletions,
      findingLines: [...(linesByPath.get(file.path) ?? [])].sort((a, b) => a - b),
    });
    byRole.set(role, list);
  }
  const groups: SmartDiffView['groups'] = [];
  for (const role of SMART_DIFF_ROLE_ORDER) {
    const list = byRole.get(role);
    if (list && list.length > 0) groups.push({ role, files: list });
  }
  return { groups, split: { tooBig: false, totalLines } };
}
