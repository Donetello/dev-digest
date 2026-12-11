import { describe, expect, it } from 'vitest';
import type { RunResult } from '../src/api/schemas.js';
import { FindingsViewSchema, toFindingsView } from '../src/run-view.js';

type F = NonNullable<RunResult['review']>['findings'][number];

const finding = (i: number, over: Partial<F> = {}): F => ({
  id: `f${i}`,
  severity: 'WARNING',
  category: 'bug',
  title: `Title ${i}`,
  file: 'src/a.ts',
  start_line: i,
  end_line: i,
  rationale: `Why ${i}`,
  suggestion: `Fix ${i}`,
  confidence: 0.5,
  dismissed: false,
  ...over,
});

const result = (findings: F[], over: Partial<RunResult> = {}): RunResult => ({
  run_id: 'run-1',
  status: 'done',
  error: null,
  pr_id: 'pr',
  pr_number: 14,
  repo_full_name: 'Donetello/pomrok',
  agent_id: 'a',
  agent_name: 'Security',
  ran_at: '2026-01-01T00:00:00Z',
  duration_ms: 10,
  review: { id: 'rv', verdict: 'request_changes', summary: 'Sum', score: 55, findings },
  ...over,
});

const concise = { limit: 50, format: 'concise' as const };

describe('toFindingsView', () => {
  it('hides dismissed findings and counts them, without counting them in totals', () => {
    const fs = Array.from({ length: 30 }, (_, i) => finding(i + 1, { dismissed: i < 3, severity: 'CRITICAL' }));
    const { value } = toFindingsView(result(fs), concise);
    expect(value.dismissed_hidden).toBe(3);
    expect(value.total_findings).toBe(27);
    expect(value.counts_by_severity).toEqual({ CRITICAL: 27, WARNING: 0, SUGGESTION: 0 });
    FindingsViewSchema.parse(value);
  });

  it('min_severity WARNING drops SUGGESTION', () => {
    const { value } = toFindingsView(
      result([finding(1, { severity: 'SUGGESTION' }), finding(2, { severity: 'WARNING' }), finding(3, { severity: 'CRITICAL' })]),
      { ...concise, minSeverity: 'WARNING' },
    );
    expect(value.findings.map((f) => f.severity)).toEqual(['CRITICAL', 'WARNING']);
    expect(value.total_findings).toBe(3);
    FindingsViewSchema.parse(value);
  });

  it('sorts by severity then confidence, and puts unknown severities last outside counts', () => {
    const { value } = toFindingsView(
      result([
        finding(1, { severity: 'major' }),
        finding(2, { severity: 'WARNING', confidence: 0.2 }),
        finding(3, { severity: 'WARNING', confidence: 0.9 }),
        finding(4, { severity: 'CRITICAL' }),
      ]),
      concise,
    );
    expect(value.findings.map((f) => f.id)).toEqual(['f4', 'f3', 'f2', 'f1']);
    expect(value.counts_by_severity).toEqual({ CRITICAL: 1, WARNING: 2, SUGGESTION: 0 });
    FindingsViewSchema.parse(value);
  });

  it('limit 5 gives shown 5', () => {
    const { value } = toFindingsView(result(Array.from({ length: 12 }, (_, i) => finding(i + 1))), { ...concise, limit: 5 });
    expect(value.shown).toBe(5);
    expect(value.findings).toHaveLength(5);
  });

  it('keeps 300 long findings within 4000 characters (concise) and 12000 (detailed)', () => {
    const fs = Array.from({ length: 300 }, (_, i) => finding(i + 1, { title: 'T'.repeat(500), rationale: 'R'.repeat(3000) }));
    const c = toFindingsView(result(fs), { limit: 300, format: 'concise' });
    expect(c.text.length).toBeLessThanOrEqual(4000);
    expect(c.value.truncated).toBe(true);
    FindingsViewSchema.parse(c.value);
    const d = toFindingsView(result(fs), { limit: 300, format: 'detailed' });
    expect(d.text.length).toBeLessThanOrEqual(12000);
    expect(d.value.findings[0]?.rationale).toBeDefined();
    FindingsViewSchema.parse(d.value);
  });

  it('formats location for single and multi-line findings', () => {
    const { value } = toFindingsView(
      result([finding(1, { start_line: 4, end_line: 4 }), finding(2, { start_line: 4, end_line: 9, severity: 'SUGGESTION' })]),
      concise,
    );
    expect(value.findings.map((f) => f.location)).toEqual(['src/a.ts:4', 'src/a.ts:4-9']);
  });

  it('has empty findings and null verdict without a review', () => {
    const { value } = toFindingsView(result([], { status: 'running', review: null }), concise);
    expect(value.findings).toEqual([]);
    expect(value.verdict).toBeNull();
    expect(value.score).toBeNull();
    expect(value.pr).toBe('Donetello/pomrok#14');
    FindingsViewSchema.parse(value);
  });

  it('detailed adds summary, category and suggestion', () => {
    const { value } = toFindingsView(result([finding(1)]), { limit: 10, format: 'detailed' });
    expect(value.summary).toBe('Sum');
    expect(value.findings[0]).toMatchObject({ category: 'bug', suggestion: 'Fix 1', rationale: 'Why 1' });
  });
});
