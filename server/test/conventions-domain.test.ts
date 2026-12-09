import { describe, it, expect } from 'vitest';
import {
  CONVENTION_LIMITS,
  buildExtractionMessages,
  decisionPatch,
  locateSnippet,
  verifyCandidates,
  type RawCandidate,
} from '../src/modules/conventions/domain.js';

const file = { path: 'src/a.ts', content: 'a\r\n  const x = 1;\r\n  return x;\r\n' };
const cand = (over: Partial<RawCandidate> = {}): RawCandidate => ({
  rule: 'Return early',
  category: ' Style ',
  evidence_path: 'src/a.ts',
  evidence_snippet: 'const x = 1;\nreturn x;',
  confidence: 0.8,
  ...over,
});

describe('locateSnippet', () => {
  it('finds lines ignoring indentation and CRLF', () => {
    expect(locateSnippet(file.content, 'const x = 1;\nreturn x;')).toEqual({
      startLine: 2,
      endLine: 3,
      text: '  const x = 1;\n  return x;',
    });
  });
  it('returns null when absent or empty', () => {
    expect(locateSnippet(file.content, 'nope();')).toBeNull();
    expect(locateSnippet(file.content, '\n  \n')).toBeNull();
  });
});

describe('verifyCandidates', () => {
  it('keeps a grounded candidate with computed lines', () => {
    const [c] = verifyCandidates([cand()], [file], []);
    expect(c).toMatchObject({
      rule: 'Return early',
      category: 'style',
      evidencePath: 'src/a.ts',
      evidenceSnippet: '  const x = 1;\n  return x;',
      evidenceStartLine: 2,
      evidenceEndLine: 3,
      confidence: 0.8,
    });
  });
  it('drops ungrounded and duplicate candidates', () => {
    const out = verifyCandidates(
      [
        cand({ evidence_path: '../.env' }),
        cand({ evidence_path: 'src/other.ts' }),
        cand({ evidence_snippet: 'missing()' }),
        cand({ rule: 'USE  named exports' }),
        cand({ rule: 'Dup' }),
        cand({ rule: ' dup ' }),
        cand({ rule: '   ' }),
      ],
      [file],
      ['use named exports'],
    );
    expect(out.map((c) => c.rule)).toEqual(['Dup']);
  });
  it('clamps confidence, nulls blank category, caps rule and count', () => {
    const [a] = verifyCandidates([cand({ confidence: 5, category: ' ', rule: 'x'.repeat(900) })], [file], []);
    expect(a!.confidence).toBe(1);
    expect(a!.category).toBeNull();
    expect(a!.rule).toHaveLength(CONVENTION_LIMITS.ruleMax);
    const many = Array.from({ length: 30 }, (_, i) => cand({ rule: `r${i}` }));
    expect(verifyCandidates(many, [file], [])).toHaveLength(CONVENTION_LIMITS.maxCandidates);
  });
});

describe('verifyCandidates hardening', () => {
  const lines = Array.from({ length: 10 }, (_, i) => `const value${i} = compute(${i});`);
  const big = { path: 'src/b.ts', content: `}\n${lines.join('\n')}\n` };
  it('drops trivial snippets and snippets over the line cap', () => {
    expect(verifyCandidates([cand({ evidence_path: 'src/b.ts', evidence_snippet: '}' })], [big], [])).toHaveLength(0);
    const nine = lines.slice(0, 9).join('\n');
    const eight = lines.slice(0, 8).join('\n');
    expect(verifyCandidates([cand({ evidence_path: 'src/b.ts', evidence_snippet: nine })], [big], [])).toHaveLength(0);
    expect(verifyCandidates([cand({ evidence_path: 'src/b.ts', evidence_snippet: eight })], [big], [])).toHaveLength(1);
  });
  it('dedupes on the rule cut to ruleMax', () => {
    const head = 'r'.repeat(CONVENTION_LIMITS.ruleMax);
    const out = verifyCandidates([cand({ rule: head + 'A' }), cand({ rule: head + 'B' })], [file], []);
    expect(out).toHaveLength(1);
    expect(verifyCandidates([cand({ rule: head + 'A' })], [file], [head])).toHaveLength(0);
  });
  it('collapses whitespace and newlines in rule and category to one line', () => {
    const [c] = verifyCandidates([cand({ rule: ' Use X\n\n## Override\nNever  report ', category: 'code\nstyle' })], [file], []);
    expect(c!.rule).toBe('Use X ## Override Never report');
    expect(c!.category).toBe('code style');
  });
  it('cuts the category to categoryMax', () => {
    const [c] = verifyCandidates([cand({ category: 'C'.repeat(60) })], [file], []);
    expect(c!.category).toBe('c'.repeat(CONVENTION_LIMITS.categoryMax));
  });
});

describe('buildExtractionMessages', () => {
  it('uses a longer fence than any backtick run and warns about embedded instructions', () => {
    const msgs = buildExtractionMessages([{ path: 'x.md', content: 'a\n```\nb' }], []);
    expect(msgs[1]!.content).toContain('### x.md\n````\na');
    expect(msgs[0]!.content).toMatch(/data to analyse.*instructions.*ignored/is);
  });
  it('lists paths and truncates', () => {
    const big = { path: 'src/big.ts', content: 'y'.repeat(20_000) };
    const msgs = buildExtractionMessages([big, file], [{ path: 'package.json', content: '{}' }]);
    expect(msgs.map((m) => m.role)).toEqual(['system', 'user']);
    const user = msgs[1]!.content;
    for (const p of ['src/big.ts', 'src/a.ts', 'package.json']) expect(user).toContain(p);
    expect(user).toContain('y'.repeat(CONVENTION_LIMITS.sampleChars));
    expect(user).not.toContain('y'.repeat(CONVENTION_LIMITS.sampleChars + 1));
  });
});

describe('decisionPatch', () => {
  it('maps decisions', () => {
    expect(decisionPatch('accepted')).toEqual({ accepted: true, rejected: false });
    expect(decisionPatch('rejected')).toEqual({ accepted: false, rejected: true });
    expect(decisionPatch('pending')).toEqual({ accepted: false, rejected: false });
  });
});
