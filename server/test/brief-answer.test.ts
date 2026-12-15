import { describe, it, expect } from 'vitest';
import { BriefAnswer, cutText, toBrief } from '../src/modules/reviews/domain/brief-answer.js';
import type { BriefFinding } from '../src/modules/reviews/domain/brief-facts.js';

/** AC-24 to AC-31, AC-48, Q2/O: what is taken from the model's answer. */

const PATHS = new Set(['src/a.ts', 'src/b.ts', 'src/c.ts', 'src/d.ts', 'src/e.ts', 'src/f.ts', 'src/g.ts']);
const NO_FINDINGS: BriefFinding[] = [];

const risk = (over: Record<string, unknown> = {}) => ({
  kind: 'security',
  title: 'Title',
  explanation: 'Explanation',
  severity: 'high',
  files: ['src/a.ts'],
  ...over,
});
const item = (path: string, line: number | null = null, reason = 'Because') => ({ path, reason, line });

function answer(over: Partial<BriefAnswer> = {}): BriefAnswer {
  return { summary: 'Summary', risks: [], review_focus: [item('src/a.ts')], ...over };
}

const run = (a: BriefAnswer, findings: BriefFinding[] = NO_FINDINGS) => toBrief(a, { paths: PATHS, findings });

function ok(a: BriefAnswer, findings: BriefFinding[] = NO_FINDINGS) {
  const r = run(a, findings);
  if (!r.ok) throw new Error('not ok');
  return r;
}

describe('BriefAnswer schema', () => {
  it('AC-24: an answer with a verdict, a score and links keeps only the agreed fields', () => {
    const parsed = BriefAnswer.parse({
      summary: 'S',
      verdict: 'APPROVE',
      score: 90,
      links: ['https://x.example'],
      risks: [{ ...risk(), score: 1, url: 'https://x.example' }],
      review_focus: [{ ...item('src/a.ts'), url: 'https://x.example' }],
    });
    const out = ok(parsed);
    expect(Object.keys(out).sort()).toEqual(['leftOut', 'ok', 'review_focus', 'risks', 'summary']);
    expect(Object.keys(out.risks[0]!).sort()).toEqual(['explanation', 'files', 'kind', 'severity', 'title']);
    expect(Object.keys(out.review_focus[0]!).sort()).toEqual(['line', 'path', 'reason']);
  });
});

describe('toBrief', () => {
  it('AC-25: leaves out an unknown file of a risk and an item for an unknown file', () => {
    const out = ok(
      answer({
        risks: [risk({ files: ['src/ghost.ts', 'src/a.ts'] })],
        review_focus: [item('src/ghost.ts'), item('src/b.ts')],
      }),
    );
    expect(out.risks[0]!.files).toEqual(['src/a.ts']);
    expect(out.review_focus.map((f) => f.path)).toEqual(['src/b.ts']);
    expect(out.leftOut).toBe(2);
  });

  it('AC-26: a risk with no file left is out, the others stay', () => {
    const out = ok(answer({ risks: [risk({ files: ['src/ghost.ts'] }), risk({ title: 'Other' })] }));
    expect(out.risks.map((r) => r.title)).toEqual(['Other']);
    expect(out.leftOut).toBe(2);
  });

  it('AC-27: 5 risks, 3 files per risk, 5 focus items with different files, the first of a repeated file stays', () => {
    const risks = Array.from({ length: 7 }, (_, i) => risk({ title: `R${i}`, files: ['src/a.ts', 'src/b.ts', 'src/c.ts', 'src/d.ts'] }));
    const focus = [item('src/a.ts', null, 'first a'), item('src/a.ts', null, 'second a'), item('src/b.ts'), item('src/c.ts'), item('src/d.ts'), item('src/e.ts'), item('src/f.ts')];
    const out = ok(answer({ risks, review_focus: focus }));
    expect(out.risks.map((r) => r.title)).toEqual(['R0', 'R1', 'R2', 'R3', 'R4']);
    expect(out.risks[0]!.files).toEqual(['src/a.ts', 'src/b.ts', 'src/c.ts']);
    expect(out.review_focus.map((f) => f.path)).toEqual(['src/a.ts', 'src/b.ts', 'src/c.ts', 'src/d.ts', 'src/e.ts']);
    expect(out.review_focus[0]!.reason).toBe('first a');
  });

  it('AC-48: risks by severity, stable inside a severity', () => {
    const out = ok(
      answer({
        risks: [
          risk({ title: 'low1', severity: 'low' }),
          risk({ title: 'high1', severity: 'high' }),
          risk({ title: 'med1', severity: 'medium' }),
          risk({ title: 'high2', severity: 'high' }),
        ],
      }),
    );
    expect(out.risks.map((r) => r.title)).toEqual(['high1', 'high2', 'med1', 'low1']);
  });

  it('AC-28: cuts texts to their limits with an ellipsis', () => {
    const out = ok(
      answer({
        summary: 's'.repeat(601),
        risks: [risk({ title: 't'.repeat(81), explanation: 'e'.repeat(301) })],
        review_focus: [item('src/a.ts', null, 'r'.repeat(161))],
      }),
    );
    expect(out.summary).toHaveLength(600);
    expect(out.summary.endsWith('…')).toBe(true);
    expect(out.risks[0]!.title).toHaveLength(80);
    expect(out.risks[0]!.explanation).toHaveLength(300);
    expect(out.review_focus[0]!.reason).toHaveLength(160);
    expect(ok(answer({ summary: 's'.repeat(600) })).summary).toBe('s'.repeat(600));
  });

  it('AC-28: never cuts inside a surrogate pair', () => {
    const text = `${'a'.repeat(598)}😀tail`;
    const cut = cutText(text, 600);
    expect(cut).toHaveLength(599);
    expect(cut.endsWith('a…')).toBe(true);
    expect(() => encodeURIComponent(cut)).not.toThrow();
  });

  it('AC-29: an unknown kind becomes other', () => {
    expect(ok(answer({ risks: [risk({ kind: 'naming' }), risk({ kind: 'perf' })] })).risks.map((r) => r.kind)).toEqual(['other', 'perf']);
  });

  it('AC-30: a line stays only for a current finding of that file', () => {
    const findings: BriefFinding[] = [
      { severity: 'WARNING', file: 'src/a.ts', line: 61, title: 't', outdated: false },
      { severity: 'WARNING', file: 'src/a.ts', line: 90, title: 't', outdated: true },
    ];
    const lineOf = (line: number) => ok(answer({ review_focus: [item('src/a.ts', line)] }), findings).review_focus[0]!.line;
    expect(lineOf(61)).toBe(61);
    expect(lineOf(70)).toBeNull();
    expect(lineOf(90)).toBeNull();
    // the same line in another file is not a match
    expect(ok(answer({ review_focus: [item('src/b.ts', 61)] }), findings).review_focus[0]!.line).toBeNull();
  });

  it('AC-31: no focus item left is not usable', () => {
    expect(run(answer({ review_focus: [item('src/ghost.ts')] }))).toEqual({ ok: false, leftOut: 1 });
    expect(run(answer({ review_focus: [] })).ok).toBe(false);
  });

  it('Q2: a broken element drops only itself', () => {
    const out = ok(
      answer({
        risks: [
          risk({ severity: 'critical', title: 'bad severity' }),
          risk({ title: '   ', }),
          risk({ explanation: '' }),
          risk({ title: 'good' }),
        ],
        review_focus: [item('src/a.ts', null, '  '), item('src/b.ts')],
      }),
    );
    expect(out.risks.map((r) => r.title)).toEqual(['good']);
    expect(out.review_focus.map((f) => f.path)).toEqual(['src/b.ts']);
    expect(out.leftOut).toBe(4);
  });

  it('Q2: a line of 0, -3 or 2.5 becomes null and is counted', () => {
    const findings: BriefFinding[] = [{ severity: 'WARNING', file: 'src/a.ts', line: 0, title: 't', outdated: false }];
    for (const line of [0, -3, 2.5]) {
      const out = ok(answer({ review_focus: [item('src/a.ts', line)] }), findings);
      expect(out.review_focus[0]!.line).toBeNull();
      expect(out.leftOut).toBe(1);
    }
  });

  it('an empty summary is not usable', () => {
    expect(run(answer({ summary: '  \n ' })).ok).toBe(false);
  });

  it('no risks is a valid result', () => {
    expect(ok(answer({ risks: [] })).risks).toEqual([]);
  });
});
