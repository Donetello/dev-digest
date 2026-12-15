import { z } from 'zod';
import { BriefRiskKind, RiskSeverity, type BriefFocusItem, type BriefRisk } from '@devdigest/shared';
import type { BriefFinding } from './brief-facts.js';

/**
 * What is taken from the model's answer of a PR brief (AC-24 to AC-31, AC-48) and the checks around it. Pure.
 * The schema has no limits and no enums: the model's values are checked and cut here, never rejected, so one
 * broken element costs only itself (assumption O). Everything the model says beyond these fields is ignored.
 */

export const BRIEF_SCHEMA_NAME = 'PrBrief';

export const BriefAnswer = z.object({
  summary: z.string(),
  risks: z.array(
    z.object({
      kind: z.string(),
      title: z.string(),
      explanation: z.string(),
      severity: z.string(),
      files: z.array(z.string()),
    }),
  ),
  review_focus: z.array(z.object({ path: z.string(), reason: z.string(), line: z.number().nullable() })),
});
export type BriefAnswer = z.infer<typeof BriefAnswer>;

export const MAX_SUMMARY = 600;
export const MAX_RISK_TITLE = 80;
export const MAX_EXPLANATION = 300;
export const MAX_REASON = 160;
const MAX_RISKS = 5;
const MAX_RISK_FILES = 3;
const MAX_FOCUS = 5;

const HIGH_SURROGATE = /[\uD800-\uDBFF]$/;

/** At most `max` UTF-16 units; a longer text ends with "…" and is never cut inside a surrogate pair (AC-28). */
export function cutText(text: string, max: number): string {
  if (text.length <= max) return text;
  let head = text.slice(0, max - 1);
  if (HIGH_SURROGATE.test(head)) head = head.slice(0, -1);
  return `${head}…`;
}

const SEVERITY_ORDER: Record<RiskSeverity, number> = { high: 0, medium: 1, low: 2 };

export type BriefParts =
  | { ok: true; summary: string; risks: BriefRisk[]; review_focus: BriefFocusItem[]; leftOut: number }
  | { ok: false; leftOut: number };

/**
 * The summary, risks and review focus of a brief made of the answer. `leftOut` counts the entries the checks
 * removed: unknown files, risks and items dropped, lines that were not usable. Entries that only exceed a
 * limit (AC-27) are not counted.
 */
export function toBrief(answer: BriefAnswer, given: { paths: ReadonlySet<string>; findings: BriefFinding[] }): BriefParts {
  let leftOut = 0;

  // risks: unknown files (AC-25), then risks without a file (AC-26) or broken (Q2)
  const risks: BriefRisk[] = [];
  for (const r of answer.risks) {
    const files: string[] = [];
    for (const path of r.files) {
      if (!given.paths.has(path)) leftOut += 1;
      else if (!files.includes(path)) files.push(path);
    }
    const title = r.title.trim();
    const explanation = r.explanation.trim();
    const severity = RiskSeverity.safeParse(r.severity.trim().toLowerCase());
    if (files.length === 0 || title === '' || explanation === '' || !severity.success) {
      leftOut += 1;
      continue;
    }
    const kind = BriefRiskKind.safeParse(r.kind.trim().toLowerCase());
    risks.push({
      kind: kind.success ? kind.data : 'other',
      title: cutText(title, MAX_RISK_TITLE),
      explanation: cutText(explanation, MAX_EXPLANATION),
      severity: severity.data,
      files: files.slice(0, MAX_RISK_FILES),
    });
  }
  // the first five in the order of the model (AC-27), then by severity, stable (AC-48)
  const kept = risks.slice(0, MAX_RISKS).sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);

  // review focus: unknown file (AC-25), broken item, one item per file (AC-27), the line only from a current finding (AC-30)
  const focus: BriefFocusItem[] = [];
  for (const item of answer.review_focus) {
    const reason = item.reason.trim();
    if (!given.paths.has(item.path) || reason === '') {
      leftOut += 1;
      continue;
    }
    if (focus.length >= MAX_FOCUS || focus.some((f) => f.path === item.path)) continue;
    let line: number | null = null;
    if (item.line !== null) {
      const usable =
        Number.isInteger(item.line) &&
        item.line >= 1 &&
        given.findings.some((f) => f.file === item.path && f.line === item.line && !f.outdated);
      if (usable) line = item.line;
      else leftOut += 1;
    }
    focus.push({ path: item.path, reason: cutText(reason, MAX_REASON), line });
  }

  const summary = answer.summary.trim();
  if (summary === '' || focus.length === 0) return { ok: false, leftOut };
  return { ok: true, summary: cutText(summary, MAX_SUMMARY), risks: kept, review_focus: focus, leftOut };
}
