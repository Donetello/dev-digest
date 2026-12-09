import type { FindingRecord, Severity } from "@devdigest/shared";
import { LOW_CONFIDENCE_THRESHOLD, SEVERITY_LEVELS, SEVERITY_ORDER } from "./constants";

/**
 * The Agent-runs tab's findings filter (one shared bar for every review run):
 * severity chips are a multi-select set (all on by default), one category or all, and
 * "hide low confidence".
 */
export interface FindingsFilter {
  severities: readonly Severity[];
  /** null = all categories. */
  category: string | null;
  hideLow: boolean;
}

export const DEFAULT_FINDINGS_FILTER: FindingsFilter = {
  severities: SEVERITY_LEVELS,
  category: null,
  hideLow: false,
};

/** Findings that pass the "hide low confidence" toggle (no sorting). */
export function filterByConfidence(findings: FindingRecord[], hideLow: boolean): FindingRecord[] {
  return hideLow ? findings.filter((f) => f.confidence >= LOW_CONFIDENCE_THRESHOLD) : findings;
}

/** How many findings of each severity. Levels without findings are 0. */
export function countBySeverity(findings: FindingRecord[]): Record<Severity, number> {
  const counts: Record<Severity, number> = { CRITICAL: 0, WARNING: 0, SUGGESTION: 0 };
  for (const f of findings) counts[f.severity] += 1;
  return counts;
}

/**
 * Chip counts: after "hide low confidence" and the category, before the severity set —
 * so a chip always shows how many findings it would add to the list.
 */
export function severityCounts(findings: FindingRecord[], filter: FindingsFilter): Record<Severity, number> {
  const pool = filterByConfidence(findings, filter.hideLow).filter(
    (f) => filter.category == null || f.category === filter.category,
  );
  return countBySeverity(pool);
}

/** Distinct categories of the findings, sorted. */
export function categoriesOf(findings: FindingRecord[]): string[] {
  return [...new Set(findings.map((f) => f.category))].sort();
}

/** Add or remove one severity from the selected set (order kept as SEVERITY_LEVELS). */
export function toggleSeverity(selected: readonly Severity[], sev: Severity): Severity[] {
  const next = selected.includes(sev) ? selected.filter((s) => s !== sev) : [...selected, sev];
  return SEVERITY_LEVELS.filter((s) => next.includes(s));
}

/** Findings the filter keeps, sorted by severity (most severe first). */
export function visibleFindings(
  findings: FindingRecord[],
  filter: FindingsFilter = DEFAULT_FINDINGS_FILTER,
): FindingRecord[] {
  const shown = filterByConfidence(findings, filter.hideLow).filter(
    (f) =>
      filter.severities.includes(f.severity) && (filter.category == null || f.category === filter.category),
  );
  return [...shown].sort(
    (a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9),
  );
}
