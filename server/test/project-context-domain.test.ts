import { describe, it, expect } from 'vitest';
import {
  countAgents,
  isDocumentPath,
  mergePaths,
  refusedPath,
  runSummary,
  tokensOf,
  toCatalogue,
  type CatalogueEntry,
} from '../src/modules/project-context/domain.js';

const ok = (path: string, content = 'text'): { path: string; state: 'ok'; content: string } => ({
  path,
  state: 'ok',
  content,
});

describe('isDocumentPath / toCatalogue (AC-1, AC-2)', () => {
  it('lists exactly the Markdown files under the three root folders', () => {
    const paths = ['specs/a.md', 'specs/x/b.MD', 'docs/c.md', 'README.md', 'server/specs/d.md', 'specs/e.txt'];
    expect(paths.filter(isDocumentPath)).toEqual(['specs/a.md', 'specs/x/b.MD', 'docs/c.md']);
  });

  it('folder names are case-sensitive and a folder prefix is not enough', () => {
    expect(isDocumentPath('Docs/x.md')).toBe(false);
    expect(isDocumentPath('SPECS/x.md')).toBe(false);
    expect(isDocumentPath('specs-old/x.md')).toBe(false);
    expect(isDocumentPath('INSIGHTS.md')).toBe(false);
    expect(isDocumentPath('insights/2026.md')).toBe(true);
  });

  it('orders by folder (specs, docs, insights) and then by character code', () => {
    const entries = toCatalogue([
      ok('insights/z.md'),
      ok('docs/b.md'),
      ok('specs/b.md'),
      ok('specs/B.md'),
      ok('docs/a.md'),
      ok('specs/a/c.md'),
      ok('README.md'),
    ]);
    expect(entries.map((e) => e.path)).toEqual([
      'specs/B.md',
      'specs/a/c.md',
      'specs/b.md',
      'docs/a.md',
      'docs/b.md',
      'insights/z.md',
    ]);
    expect(entries.map((e) => e.source)).toEqual(['specs', 'specs', 'specs', 'docs', 'docs', 'insights']);
  });

  it('gives tokens and content only to ok documents (AC-14, AC-15)', () => {
    const [a, b, c] = toCatalogue([
      ok('docs/a.md', 'x'.repeat(10)),
      { path: 'docs/b.md', state: 'too_large', content: null },
      { path: 'docs/c.md', state: 'unreadable', content: null },
    ]) as [CatalogueEntry, CatalogueEntry, CatalogueEntry];
    expect(a).toMatchObject({ state: 'ok', tokens: 3, content: 'x'.repeat(10) });
    expect(b).toMatchObject({ state: 'too_large', tokens: null, content: null });
    expect(c).toMatchObject({ state: 'unreadable', tokens: null, content: null });
  });
});

describe('tokensOf (AC-3)', () => {
  it('is characters / 4 rounded up', () => {
    expect(tokensOf('x'.repeat(10))).toBe(3);
    expect(tokensOf('x'.repeat(8))).toBe(2);
    expect(tokensOf('')).toBe(0);
  });
});

describe('countAgents (AC-4)', () => {
  it('counts each agent once, whether it holds the path itself or through skills', () => {
    const counts = countAgents([
      { agentId: 'A', path: 'specs/a.md' },
      { agentId: 'A', path: 'specs/a.md' },
      { agentId: 'B', path: 'specs/a.md' },
      { agentId: 'B', path: 'docs/b.md' },
    ]);
    expect(counts.get('specs/a.md')).toBe(2);
    expect(counts.get('docs/b.md')).toBe(1);
    expect(counts.get('docs/none.md')).toBeUndefined();
  });
});

describe('mergePaths (AC-41)', () => {
  it('own first, then each skill in its order, each path once at its first place', () => {
    expect(mergePaths(['a', 'b'], [['b', 'c'], ['a', 'e']])).toEqual(['a', 'b', 'c', 'e']);
    expect(mergePaths([], [])).toEqual([]);
  });
});

describe('refusedPath (AC-31)', () => {
  const catalogue = toCatalogue([
    ok('specs/a.md'),
    { path: 'specs/big.md', state: 'too_large', content: null },
    { path: 'specs/link.md', state: 'unreadable', content: null },
  ]);

  it('refuses an added path that is missing, too large or unreadable', () => {
    expect(refusedPath([], ['specs/a.md', 'specs/gone.md'], catalogue)).toBe('specs/gone.md');
    expect(refusedPath([], ['specs/big.md'], catalogue)).toBe('specs/big.md');
    expect(refusedPath([], ['specs/link.md'], catalogue)).toBe('specs/link.md');
  });

  it('lets a path that is already in the set stay although it is gone', () => {
    expect(refusedPath(['specs/gone.md'], ['specs/gone.md', 'specs/a.md'], catalogue)).toBeNull();
  });
});

describe('runSummary (ui.md section 5, A-4)', () => {
  it('names nothing attached', () => {
    expect(runSummary([], [])).toBe('Project context: none attached');
  });

  it('lists the included paths with the total tokens', () => {
    expect(
      runSummary(
        [
          { path: 'specs/a.md', tokens: 100 },
          { path: 'docs/b.md', tokens: 50 },
        ],
        [],
      ),
    ).toBe('Project context: 2 of 2 documents loaded — specs/a.md, docs/b.md (≈150 tokens)');
  });

  it('adds the skipped paths with their reasons at the end', () => {
    expect(
      runSummary([{ path: 'specs/a.md', tokens: 7 }], [
        { path: 'specs/gone.md', reason: 'missing' },
        { path: 'docs/e.md', reason: 'empty' },
      ]),
    ).toBe(
      'Project context: 1 of 3 documents loaded — specs/a.md (≈7 tokens); skipped: specs/gone.md (missing), docs/e.md (empty)',
    );
  });

  it('when all were skipped there is no dash part', () => {
    expect(runSummary([], [{ path: 'specs/a.md', reason: 'repository not cloned' }])).toBe(
      'Project context: 0 of 1 documents loaded; skipped: specs/a.md (repository not cloned)',
    );
  });
});
