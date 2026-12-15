import { describe, it, expect } from 'vitest';
import {
  buildBriefFacts,
  factGaps,
  type BriefBlastIn,
  type BriefFactsInput,
  type BriefReviewIn,
} from '../src/modules/reviews/domain/brief-facts.js';

const BLAST: BriefBlastIn = {
  stats: { symbols: 0, callers: 0, endpoints: 0, crons: 0 },
  downstream: [],
  degraded: false,
  reason: null,
};

const HEAD = 'head1';
const T0 = new Date('2026-01-02T10:00:00Z');

function input(over: Partial<BriefFactsInput> = {}): BriefFactsInput {
  return {
    title: 'Title',
    headSha: HEAD,
    lastReviewedSha: HEAD,
    files: [{ path: 'src/a.ts', additions: 1, deletions: 0 }],
    blast: BLAST,
    reviews: [],
    intent: null,
    commits: { commits: [{ sha: HEAD, committerDate: '2026-01-02T09:00:00Z' }] },
    ...over,
  };
}

function review(over: Partial<BriefReviewIn> & { findings?: BriefReviewIn['findings'] }): BriefReviewIn {
  return { reviewId: 'r1', agentId: 'a1', startedAt: T0, findings: [], ...over };
}

const finding = (file: string, startLine: number, severity = 'WARNING', title = 't', dismissed = false) => ({
  file,
  startLine,
  severity,
  title,
  dismissed,
});

describe('F-1 files', () => {
  it('orders by role, then more changed lines, then path in code-unit order', () => {
    const facts = buildBriefFacts(
      input({
        files: [
          { path: 'README.md', additions: 100, deletions: 0 },
          { path: 'src/b.ts', additions: 1, deletions: 1 },
          { path: 'src/a.ts', additions: 1, deletions: 1 },
          { path: 'src/z.ts', additions: 9, deletions: 9 },
          { path: 'test/x.test.ts', additions: 5, deletions: 5 },
          { path: 'Src/upper.ts', additions: 1, deletions: 1 },
        ],
      }),
    );
    expect(facts.files.map((f) => f.path)).toEqual([
      'src/z.ts',
      'Src/upper.ts',
      'src/a.ts',
      'src/b.ts',
      'test/x.test.ts',
      'README.md',
    ]);
    expect(facts.files[0]).toMatchObject({ role: 'core', additions: 9, deletions: 9 });
  });

  it('cuts 151 files to 150 and keeps the total', () => {
    const files = Array.from({ length: 151 }, (_, i) => ({ path: `src/f${String(i).padStart(3, '0')}.ts`, additions: 1, deletions: 0 }));
    const facts = buildBriefFacts(input({ files }));
    expect(facts.files).toHaveLength(150);
    expect(facts.filesTotal).toBe(151);
    expect(facts.files[149]!.path).toBe('src/f149.ts');
  });
});

describe('F-2 blast', () => {
  it('slices 21 symbols, 6 callers, 11 endpoints and 11 crons per symbol; keeps the numbers', () => {
    const sym = (i: number) => ({
      symbol: `s${i}`,
      callers: Array.from({ length: 6 }, (_, k) => ({ name: `c${k}`, file: 'f.ts', line: k + 1 })),
      endpoints: Array.from({ length: 11 }, (_, k) => `GET /e${k}`),
      crons: Array.from({ length: 11 }, (_, k) => `cron${k}`),
    });
    const blast: BriefBlastIn = {
      stats: { symbols: 21, callers: 126, endpoints: 231, crons: 231 },
      downstream: Array.from({ length: 21 }, (_, i) => sym(i)),
      degraded: true,
      reason: 'index_partial',
    };
    const out = buildBriefFacts(input({ blast })).blast;
    expect(out.downstream).toHaveLength(20);
    expect(out.downstream[0]!.callers).toHaveLength(5);
    expect(out.downstream[0]!.endpoints).toHaveLength(10);
    expect(out.downstream[0]!.crons).toHaveLength(10);
    expect(out.stats).toEqual(blast.stats);
    expect(out.degraded).toBe(true);
    expect(out.reason).toBe('index_partial');
  });
});

describe('F-3 findings and F-5 title', () => {
  it('drops dismissed findings and files outside the facts; cuts titles to 200', () => {
    const facts = buildBriefFacts(
      input({
        reviews: [
          review({
            findings: [
              finding('src/a.ts', 1, 'WARNING', 'x'.repeat(201)),
              finding('src/a.ts', 2, 'WARNING', 'gone', true),
              finding('src/other.ts', 3),
            ],
          }),
        ],
      }),
    );
    expect(facts.findings).toHaveLength(1);
    expect(facts.findings[0]!.title).toHaveLength(200);
  });

  it('a file outside the 150 takes its findings out', () => {
    const files = Array.from({ length: 151 }, (_, i) => ({ path: `src/f${String(i).padStart(3, '0')}.ts`, additions: 1, deletions: 0 }));
    const facts = buildBriefFacts(input({ files, reviews: [review({ findings: [finding('src/f150.ts', 1), finding('src/f000.ts', 1)] })] }));
    expect(facts.findings.map((f) => f.file)).toEqual(['src/f000.ts']);
  });

  it('only the newest review of each agent counts; a review without an agent counts alone', () => {
    const facts = buildBriefFacts(
      input({
        reviews: [
          review({ reviewId: 'new', agentId: 'a1', findings: [finding('src/a.ts', 1)] }),
          review({ reviewId: 'old', agentId: 'a1', findings: [finding('src/a.ts', 2)] }),
          review({ reviewId: 'n1', agentId: null, findings: [finding('src/a.ts', 3)] }),
          review({ reviewId: 'n2', agentId: null, findings: [finding('src/a.ts', 4)] }),
        ],
      }),
    );
    expect(facts.findings.map((f) => f.line)).toEqual([1, 3, 4]);
  });

  it('orders current before outdated, then severity, other, file and line; caps at 30', () => {
    const facts = buildBriefFacts(
      input({
        files: [
          { path: 'src/a.ts', additions: 1, deletions: 0 },
          { path: 'src/b.ts', additions: 1, deletions: 0 },
        ],
        reviews: [
          review({
            reviewId: 'cur',
            agentId: 'a1',
            startedAt: new Date('2026-01-02T10:00:00Z'),
            findings: [
              finding('src/b.ts', 1, 'SUGGESTION'),
              finding('src/a.ts', 9, 'WARNING'),
              finding('src/a.ts', 2, 'WARNING'),
              finding('src/a.ts', 5, 'ODD'),
              finding('src/a.ts', 7, 'CRITICAL'),
            ],
          }),
          review({
            reviewId: 'old',
            agentId: 'a2',
            startedAt: new Date('2026-01-02T08:00:00Z'),
            findings: [finding('src/a.ts', 1, 'CRITICAL')],
          }),
        ],
      }),
    );
    expect(facts.findings.map((f) => `${f.outdated ? 'o' : 'c'}${f.severity}${f.file.slice(-4, -3)}${f.line}`)).toEqual([
      'cCRITICALa7',
      'cWARNINGa2',
      'cWARNINGa9',
      'cSUGGESTIONb1',
      'cODDa5',
      'oCRITICALa1',
    ]);

    const many = Array.from({ length: 40 }, (_, i) => finding('src/a.ts', i + 1));
    expect(buildBriefFacts(input({ reviews: [review({ findings: many })] })).findings).toHaveLength(30);
  });

  it('cuts the PR title to 300', () => {
    expect(buildBriefFacts(input({ title: 'x'.repeat(301) })).title).toHaveLength(300);
    expect(buildBriefFacts(input({ title: 'x'.repeat(300) })).title).toHaveLength(300);
  });
});

describe('F-6 possibly outdated', () => {
  const outdatedOf = (over: Partial<BriefFactsInput>, startedAt = T0) =>
    buildBriefFacts(input({ ...over, reviews: [review({ startedAt, findings: [finding('src/a.ts', 1)] })] })).findings[0]!
      .outdated;

  it('is current when the last reviewed commit is the head and the newest commit is not later than the start', () => {
    expect(outdatedOf({})).toBe(false);
    // equal times count as not later
    expect(outdatedOf({ commits: { commits: [{ sha: HEAD, committerDate: T0.toISOString() }] } })).toBe(false);
  });

  it('is outdated when the last reviewed commit is null or another one (EC-26)', () => {
    expect(outdatedOf({ lastReviewedSha: null })).toBe(true);
    expect(outdatedOf({ lastReviewedSha: 'older' })).toBe(true);
  });

  it('is outdated when the commits are not known (EC-28)', () => {
    expect(outdatedOf({ commits: null })).toBe(true);
    expect(outdatedOf({ commits: { commits: [{ sha: 'other', committerDate: '2026-01-01T00:00:00Z' }] } })).toBe(true);
    expect(
      outdatedOf({
        commits: {
          commits: [
            { sha: HEAD, committerDate: '2026-01-01T00:00:00Z' },
            { sha: 'x', committerDate: null },
          ],
        },
      }),
    ).toBe(true);
    expect(outdatedOf({ commits: { commits: [{ sha: HEAD, committerDate: 'not a date' }] } })).toBe(true);
  });

  it('is outdated when a commit is later than the start of the review (EC-27, EC-29)', () => {
    expect(outdatedOf({ commits: { commits: [{ sha: HEAD, committerDate: '2026-01-02T10:00:01Z' }] } })).toBe(true);
  });

  it('compares dates as dates, not as text', () => {
    // "+02:00" text sorts after "Z" text of the same instant order, but the instant is earlier
    expect(outdatedOf({ commits: { commits: [{ sha: HEAD, committerDate: '2026-01-02T11:30:00+02:00' }] } })).toBe(false);
  });

  it('AC-49: a review of another agent from before the newest commit is the only one marked', () => {
    const facts = buildBriefFacts(
      input({
        commits: {
          commits: [
            { sha: 'c0', committerDate: '2026-01-02T08:00:00Z' },
            { sha: HEAD, committerDate: '2026-01-02T09:00:00Z' },
          ],
        },
        reviews: [
          review({ reviewId: 'r1', agentId: 'a1', startedAt: new Date('2026-01-02T09:30:00Z'), findings: [finding('src/a.ts', 1)] }),
          review({ reviewId: 'r2', agentId: 'a2', startedAt: new Date('2026-01-02T08:30:00Z'), findings: [finding('src/a.ts', 2)] }),
        ],
      }),
    );
    expect(facts.findings.map((f) => [f.line, f.outdated])).toEqual([
      [1, false],
      [2, true],
    ]);
  });
});

describe('factGaps', () => {
  const base = { intent: true, blastDegraded: false, refreshed: true, filesGiven: 3, filesTotal: 3, findings: [] };

  it('EC-17: complete and empty means no gap', () => {
    expect(factGaps(base)).toEqual([]);
  });

  it('lists every gap in the order of the screen', () => {
    const findings = [
      { severity: 'WARNING', file: 'a', line: 1, title: 't', outdated: true },
      { severity: 'WARNING', file: 'a', line: 2, title: 't', outdated: true },
      { severity: 'WARNING', file: 'a', line: 3, title: 't', outdated: false },
    ];
    expect(
      factGaps({ intent: false, blastDegraded: true, refreshed: false, filesGiven: 150, filesTotal: 151, findings }),
    ).toEqual([
      { kind: 'no_intent' },
      { kind: 'blast_incomplete' },
      { kind: 'files_not_refreshed' },
      { kind: 'files_cut', given: 150, total: 151 },
      { kind: 'findings_outdated', outdated: 2, total: 3 },
    ]);
  });

  it('AC-50: no outdated finding means no such gap', () => {
    const findings = [{ severity: 'WARNING', file: 'a', line: 1, title: 't', outdated: false }];
    expect(factGaps({ ...base, findings })).toEqual([]);
  });
});
