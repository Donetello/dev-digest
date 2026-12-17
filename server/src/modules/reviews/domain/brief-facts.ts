import type { BriefGap, SmartDiffRole } from '@devdigest/shared';
import { classifyFile } from '../domain.js';
import { SMART_DIFF_ROLE_ORDER } from './smart-diff-rules.js';

/**
 * The facts of a PR brief (rules F-1 to F-6 of the spec): what code decides before the model is asked.
 * Pure: no I/O, no clock. Nothing here is a patch, a description, a commit message or a finding explanation.
 */

export const MAX_FILES = 150;
export const MAX_SYMBOLS = 20;
export const MAX_CALLERS = 5;
export const MAX_ENDPOINTS = 10;
export const MAX_CRONS = 10;
export const MAX_FINDINGS = 30;
export const MAX_FINDING_TITLE = 200;
export const MAX_PR_TITLE = 300;

export interface BriefReviewIn {
  reviewId: string;
  agentId: string | null;
  /** Start of the run that made the review, else the time of the review. */
  startedAt: Date;
  findings: { file: string; startLine: number; severity: string; title: string; dismissed: boolean }[];
}

/** `BlastView` of `blast/domain.ts`, structurally (a sibling module is not imported). */
export interface BriefBlastIn {
  stats: { symbols: number; callers: number; endpoints: number; crons: number };
  downstream: {
    symbol: string;
    callers: { name: string; file: string; line: number }[];
    endpoints: string[];
    crons: string[];
  }[];
  degraded: boolean;
  reason: string | null;
}

export interface BriefIntentIn {
  intent: string;
  inScope: string[];
  outOfScope: string[];
  confidence: string;
}

/** The commits GitHub gave; `null` input means GitHub gave none. */
export interface CommitDates {
  commits: { sha: string; committerDate: string | null }[];
}

export interface BriefFinding {
  severity: string;
  file: string;
  line: number;
  title: string;
  outdated: boolean;
}

export interface BriefFile {
  path: string;
  role: SmartDiffRole;
  additions: number;
  deletions: number;
}

export interface BriefFacts {
  title: string;
  headSha: string;
  files: BriefFile[];
  filesTotal: number;
  blast: BriefBlastIn;
  findings: BriefFinding[];
  intent: BriefIntentIn | null;
}

export interface BriefFactsInput {
  title: string;
  headSha: string;
  lastReviewedSha: string | null;
  files: { path: string; additions: number; deletions: number }[];
  blast: BriefBlastIn;
  /** Newest review first. */
  reviews: BriefReviewIn[];
  intent: BriefIntentIn | null;
  commits: CommitDates | null;
}

/** Locale-independent order (UTF-16 code units), the same on every machine. */
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const HIGH_SURROGATE = /[\uD800-\uDBFF]$/;

/** At most `max` UTF-16 units, never cutting a surrogate pair. */
export function head(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return HIGH_SURROGATE.test(cut) ? cut.slice(0, -1) : cut;
}

const SEVERITY_ORDER = ['CRITICAL', 'WARNING', 'SUGGESTION'];
const severityRank = (s: string): number => {
  const i = SEVERITY_ORDER.indexOf(s);
  return i === -1 ? SEVERITY_ORDER.length : i;
};

/** F-1: role order, more changed lines first, then path. At most 150 files; the total is kept. */
function orderFiles(files: BriefFactsInput['files']): { files: BriefFile[]; total: number } {
  const roleRank = new Map<SmartDiffRole, number>(SMART_DIFF_ROLE_ORDER.map((r, i) => [r, i]));
  const withRole = files.map((f) => ({
    path: f.path,
    role: classifyFile(f.path),
    additions: f.additions,
    deletions: f.deletions,
  }));
  withRole.sort(
    (a, b) =>
      (roleRank.get(a.role) ?? 0) - (roleRank.get(b.role) ?? 0) ||
      b.additions + b.deletions - (a.additions + a.deletions) ||
      cmp(a.path, b.path),
  );
  return { files: withRole.slice(0, MAX_FILES), total: withRole.length };
}

/** F-2: the numbers as they are; the first 20 symbols, at most 5 callers, 10 endpoints and 10 crons each. */
function sliceBlast(blast: BriefBlastIn): BriefBlastIn {
  return {
    stats: { ...blast.stats },
    downstream: blast.downstream.slice(0, MAX_SYMBOLS).map((g) => ({
      symbol: g.symbol,
      callers: g.callers.slice(0, MAX_CALLERS).map((c) => ({ name: c.name, file: c.file, line: c.line })),
      endpoints: g.endpoints.slice(0, MAX_ENDPOINTS),
      crons: g.crons.slice(0, MAX_CRONS),
    })),
    degraded: blast.degraded,
    reason: blast.reason,
  };
}

/**
 * F-6: the newest committer date of the commits, or null when it is not known: GitHub gave none, the head commit
 * is not in the list, or a commit has no (readable) date.
 */
function newestCommitDate(commits: CommitDates | null, headSha: string): Date | null {
  if (commits === null || !commits.commits.some((c) => c.sha === headSha)) return null;
  let newest: Date | null = null;
  for (const c of commits.commits) {
    if (c.committerDate === null) return null;
    const d = new Date(c.committerDate);
    if (Number.isNaN(d.getTime())) return null;
    if (newest === null || d.getTime() > newest.getTime()) newest = d;
  }
  return newest;
}

/** F-6, one reading per review: current only when both conditions hold; every unknown makes it outdated. */
function isOutdated(review: BriefReviewIn, input: BriefFactsInput, newest: Date | null): boolean {
  if (input.lastReviewedSha === null || input.lastReviewedSha !== input.headSha) return true;
  if (newest === null) return true;
  return newest.getTime() > review.startedAt.getTime();
}

/** F-3: findings of the newest review of each agent (key: agent id, else review id), see `latestFindingRefs`. */
function pickFindings(input: BriefFactsInput, paths: ReadonlySet<string>): BriefFinding[] {
  const newest = newestCommitDate(input.commits, input.headSha);
  const seen = new Set<string>();
  const out: BriefFinding[] = [];
  for (const review of input.reviews) {
    const key = review.agentId ?? review.reviewId;
    if (seen.has(key)) continue;
    seen.add(key);
    const outdated = isOutdated(review, input, newest);
    for (const f of review.findings) {
      if (f.dismissed || !paths.has(f.file)) continue;
      out.push({
        severity: f.severity,
        file: f.file,
        line: f.startLine,
        title: head(f.title, MAX_FINDING_TITLE),
        outdated,
      });
    }
  }
  out.sort(
    (a, b) =>
      Number(a.outdated) - Number(b.outdated) ||
      severityRank(a.severity) - severityRank(b.severity) ||
      cmp(a.file, b.file) ||
      a.line - b.line,
  );
  return out.slice(0, MAX_FINDINGS);
}

export function buildBriefFacts(input: BriefFactsInput): BriefFacts {
  const { files, total } = orderFiles(input.files);
  const paths = new Set(files.map((f) => f.path));
  return {
    title: head(input.title, MAX_PR_TITLE),
    headSha: input.headSha,
    files,
    filesTotal: total,
    blast: sliceBlast(input.blast),
    findings: pickFindings(input, paths),
    intent: input.intent,
  };
}

/** The gaps of the facts, in the order of the notices of the screen. */
export function factGaps(f: {
  intent: boolean;
  blastDegraded: boolean;
  refreshed: boolean;
  filesGiven: number;
  filesTotal: number;
  findings: BriefFinding[];
}): BriefGap[] {
  const gaps: BriefGap[] = [];
  if (!f.intent) gaps.push({ kind: 'no_intent' });
  if (f.blastDegraded) gaps.push({ kind: 'blast_incomplete' });
  if (!f.refreshed) gaps.push({ kind: 'files_not_refreshed' });
  if (f.filesGiven < f.filesTotal) gaps.push({ kind: 'files_cut', given: f.filesGiven, total: f.filesTotal });
  const outdated = f.findings.filter((x) => x.outdated).length;
  if (outdated > 0) gaps.push({ kind: 'findings_outdated', outdated, total: f.findings.length });
  return gaps;
}
