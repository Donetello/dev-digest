import { describe, it, expect } from 'vitest';
import type { PrBrief } from '@devdigest/shared';
import { outdatedReasons, parseStoredBrief, stripNul, toStoredJson, type StoredBrief } from '../src/modules/reviews/domain/brief-record.js';

/** AC-40, AC-51: the stored brief and the reasons it is out of date. */

const brief: PrBrief = {
  head_sha: 'h1',
  generated_at: '2026-12-15T10:00:10.000Z',
  summary: 'S',
  risks: [],
  review_focus: [{ path: 'src/a.ts', reason: 'r', line: null }],
  gaps: [],
  based_on: { intent: true, files: 3, findings: 1 },
  provider: 'openrouter',
  model: 'm',
  tokens_in: 1,
  tokens_out: 2,
  cost_usd: null,
};
const stored: StoredBrief = { brief, factsAt: '2026-12-15T10:00:00.000Z' };
const before = new Date('2026-12-15T09:59:59.000Z');
const after = new Date('2026-12-15T10:00:01.000Z');
const now = (over: Partial<Parameters<typeof outdatedReasons>[1]> = {}) => ({
  headSha: 'h1',
  intentUpdatedAt: before,
  lastReviewAt: before,
  ...over,
});

describe('outdatedReasons', () => {
  it('none when nothing changed after the facts', () => {
    expect(outdatedReasons(stored, now())).toEqual([]);
    expect(outdatedReasons(stored, now({ intentUpdatedAt: null, lastReviewAt: null }))).toEqual([]);
    // the same instant is not later
    expect(outdatedReasons(stored, now({ intentUpdatedAt: new Date(stored.factsAt) }))).toEqual([]);
  });

  it('new_commits: the head commit differs', () => {
    expect(outdatedReasons(stored, now({ headSha: 'h2' }))).toEqual(['new_commits']);
  });

  it('new_intent: the Intent was derived after the facts', () => {
    expect(outdatedReasons(stored, now({ intentUpdatedAt: after }))).toEqual(['new_intent']);
  });

  it('new_review: a review ended after the facts', () => {
    expect(outdatedReasons(stored, now({ lastReviewAt: after }))).toEqual(['new_review']);
  });

  it('all three at once', () => {
    expect(outdatedReasons(stored, now({ headSha: 'h2', intentUpdatedAt: after, lastReviewAt: after }))).toEqual([
      'new_commits',
      'new_intent',
      'new_review',
    ]);
  });
});

describe('stored JSON', () => {
  it('round-trips', () => {
    expect(parseStoredBrief(toStoredJson(stored))).toEqual(stored);
  });

  it('another shape is no brief', () => {
    expect(parseStoredBrief({})).toBeNull();
    expect(parseStoredBrief(null)).toBeNull();
    expect(parseStoredBrief({ intent: 'x', blast: {}, risks: [], history: [] })).toBeNull();
    expect(parseStoredBrief({ brief: { ...brief, summary: '' }, facts_at: 'x' })).toBeNull();
  });

  it('drops U+0000 from every text', () => {
    expect(stripNul({ a: ['x\u0000y'], 'k\u0000': { b: 'z\u0000' } })).toEqual({ a: ['xy'], k: { b: 'z' } });
  });
});
