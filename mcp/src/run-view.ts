import { z } from 'zod';
import type { RunResult } from './api/schemas.js';
import { clip, fitJson, TEXT_CAP } from './format.js';

const SEVERITIES = ['CRITICAL', 'WARNING', 'SUGGESTION'] as const;
export type Severity = (typeof SEVERITIES)[number];
const RANK: Record<string, number> = { CRITICAL: 0, WARNING: 1, SUGGESTION: 2 };
const UNKNOWN_RANK = 3;

const FindingView = z.object({
  id: z.string(),
  severity: z.string(),
  location: z.string(),
  title: z.string(),
  message: z.string(),
  // detailed only
  category: z.string().optional(),
  confidence: z.number().optional(),
  rationale: z.string().optional(),
  suggestion: z.string().nullable().optional(),
});

/** outputSchema of run_agent_on_pr and get_findings. */
export const FindingsViewSchema = z.object({
  run_id: z.string(),
  status: z.string(),
  pr: z.string().nullable(),
  agent: z.string().nullable(),
  verdict: z.string().nullable(),
  score: z.number().nullable(),
  counts_by_severity: z.object({ CRITICAL: z.number(), WARNING: z.number(), SUGGESTION: z.number() }),
  total_findings: z.number(),
  dismissed_hidden: z.number(),
  shown: z.number(),
  findings: z.array(FindingView),
  truncated: z.boolean(),
  note: z.string().optional(),
  retry_after_seconds: z.number().optional(),
  summary: z.string().optional(),
});
export type FindingsView = z.infer<typeof FindingsViewSchema>;

export interface ViewOptions {
  minSeverity?: Severity;
  limit: number;
  format: 'concise' | 'detailed';
}

const rankOf = (severity: string): number => RANK[severity] ?? UNKNOWN_RANK;

const TRUNCATION_NOTE =
  'Output truncated: showing <k> of <n> findings. Narrow with min_severity or a smaller limit; use response_format "detailed" with limit ≤ 5 for full text.';

/** The compact view of a run result. Dismissed findings are hidden and counted. */
export function toFindingsView(r: RunResult, o: ViewOptions): { value: FindingsView; text: string } {
  const all = r.review?.findings ?? [];
  const live = all.filter((f) => !f.dismissed);
  const counts = { CRITICAL: 0, WARNING: 0, SUGGESTION: 0 };
  for (const f of live) {
    if (f.severity === 'CRITICAL' || f.severity === 'WARNING' || f.severity === 'SUGGESTION') counts[f.severity] += 1;
  }
  const maxRank = o.minSeverity ? RANK[o.minSeverity] ?? UNKNOWN_RANK : UNKNOWN_RANK;
  const picked = live
    .filter((f) => (o.minSeverity ? rankOf(f.severity) <= maxRank : true))
    .sort((a, b) => rankOf(a.severity) - rankOf(b.severity) || b.confidence - a.confidence)
    .slice(0, o.limit);
  const detailed = o.format === 'detailed';
  const findings = picked.map((f) => ({
    id: f.id,
    severity: f.severity,
    location: f.end_line > f.start_line ? `${f.file}:${f.start_line}-${f.end_line}` : `${f.file}:${f.start_line}`,
    title: clip(f.title, 200),
    message: clip(f.rationale, 160),
    ...(detailed
      ? {
          category: f.category,
          confidence: f.confidence,
          rationale: clip(f.rationale, 1500),
          suggestion: f.suggestion === null ? null : clip(f.suggestion, 800),
        }
      : {}),
  }));
  const value: FindingsView = {
    run_id: r.run_id,
    status: r.status,
    pr: r.repo_full_name && r.pr_number !== null ? `${r.repo_full_name}#${r.pr_number}` : null,
    agent: r.agent_name,
    verdict: r.review?.verdict ?? null,
    score: r.review?.score ?? null,
    counts_by_severity: counts,
    total_findings: live.length,
    dismissed_hidden: all.length - live.length,
    shown: findings.length,
    findings,
    truncated: false,
    ...(detailed && r.review?.summary ? { summary: clip(r.review.summary, 2000) } : {}),
  };
  return fitJson(value, (v) => v.findings, TEXT_CAP[o.format], TRUNCATION_NOTE);
}
