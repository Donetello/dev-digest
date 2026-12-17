import { describe, it, expect } from 'vitest';
import type { OnboardingGeneration, OnboardingTour } from '@devdigest/shared';
import { nextRecord, parseStoredRecord, stripNul, type TourRecord } from '../src/modules/onboarding-tour/domain/record.js';

/** AC-13, AC-42, AC-45, AC-46: what is stored after each way a generation can end. */

const tourOf = (kind: 'full' | 'skeleton', marker: string, reason: OnboardingTour['skeleton_reason'] = null): OnboardingTour => ({
  kind,
  skeleton_reason: kind === 'skeleton' ? (reason ?? 'no_index') : null,
  basis: 'import_graph',
  main_language: 'JavaScript/TypeScript',
  commit: marker,
  generated_at: '2026-12-14T10:00:00.000Z',
  files_indexed: 1,
  files_total: 1,
  tree_files: 1,
  architecture: { overview: kind === 'full' ? marker : null, stack: [], nodes: [], edges: [], linked_paths: [] },
  critical_paths: [],
  reading_path: [],
  run_steps: [],
  readme_path: null,
  first_tasks: [],
});

const generation = (at: string): OnboardingGeneration => ({ at, model_requests: 1, tokens_in: 10, tokens_out: 5, cost_usd: 0.01 });

const full = (m: string) => tourOf('full', m);
const skeleton = (m: string, reason: OnboardingTour['skeleton_reason'] = 'timeout') => tourOf('skeleton', m, reason);

const stored = (tour: OnboardingTour | null): TourRecord => ({
  tour,
  last_generation: generation('2026-12-14T09:00:00.000Z'),
  last_failure: { reason: 'timeout', at: '2026-12-14T09:00:00.000Z' },
});

const NOW = '2026-12-14T11:00:00.000Z';

describe('nextRecord', () => {
  describe('stored: nothing', () => {
    it('full -> the tour, no failure', () => {
      expect(nextRecord(null, { generation: generation(NOW), result: full('f') })).toEqual({
        tour: full('f'),
        last_generation: generation(NOW),
        last_failure: null,
      });
    });

    it('skeleton -> stored as the tour (no full tour yet), no failure', () => {
      const r = nextRecord(null, { generation: generation(NOW), result: skeleton('s') });
      expect(r.tour).toEqual(skeleton('s'));
      expect(r.last_failure).toBeNull();
    });

    it('internal -> no tour, the usage and the failure', () => {
      expect(nextRecord(null, { generation: generation(NOW), result: 'internal' })).toEqual({
        tour: null,
        last_generation: generation(NOW),
        last_failure: { reason: 'internal', at: NOW },
      });
    });
  });

  describe('stored: a skeleton', () => {
    it('full replaces it; failure cleared', () => {
      const r = nextRecord(stored(skeleton('old')), { generation: generation(NOW), result: full('f') });
      expect(r.tour).toEqual(full('f'));
      expect(r.last_failure).toBeNull();
    });

    it('a new skeleton replaces it', () => {
      const r = nextRecord(stored(skeleton('old')), { generation: generation(NOW), result: skeleton('new', 'no_key') });
      expect(r.tour).toEqual(skeleton('new', 'no_key'));
      expect(r.last_failure).toBeNull();
    });

    it('internal: the stored skeleton survives', () => {
      const r = nextRecord(stored(skeleton('old')), { generation: generation(NOW), result: 'internal' });
      expect(r.tour).toEqual(skeleton('old'));
      expect(r.last_failure).toEqual({ reason: 'internal', at: NOW });
    });
  });

  describe('stored: a full tour', () => {
    it('full replaces it; failure cleared', () => {
      const r = nextRecord(stored(full('old')), { generation: generation(NOW), result: full('new') });
      expect(r.tour).toEqual(full('new'));
      expect(r.last_failure).toBeNull();
      expect(r.last_generation).toEqual(generation(NOW));
    });

    it('a skeleton does not replace it: the old tour, the reason as the failure, the new usage (AC-42, AC-45, AC-46)', () => {
      const r = nextRecord(stored(full('old')), { generation: generation(NOW), result: skeleton('s', 'timeout') });
      expect(r.tour).toEqual(full('old'));
      expect(r.last_failure).toEqual({ reason: 'timeout', at: NOW });
      expect(r.last_generation).toEqual(generation(NOW));
    });

    it('internal: the old tour, internal failure, the new usage', () => {
      const r = nextRecord(stored(full('old')), { generation: generation(NOW), result: 'internal' });
      expect(r.tour).toEqual(full('old'));
      expect(r.last_failure).toEqual({ reason: 'internal', at: NOW });
      expect(r.last_generation).toEqual(generation(NOW));
    });
  });

  it('skeleton, then full, then full: after each step the newest one (AC-13)', () => {
    let rec = nextRecord(null, { generation: generation('2026-12-14T10:00:00.000Z'), result: skeleton('1') });
    expect(rec.tour?.commit).toBe('1');
    rec = nextRecord(rec, { generation: generation('2026-12-14T10:01:00.000Z'), result: full('2') });
    expect(rec.tour?.commit).toBe('2');
    rec = nextRecord(rec, { generation: generation('2026-12-14T10:02:00.000Z'), result: full('3') });
    expect(rec.tour?.commit).toBe('3');
  });

  it('does not change what it is given', () => {
    const before = stored(full('old'));
    const copy = structuredClone(before);
    nextRecord(before, { generation: generation(NOW), result: 'internal' });
    expect(before).toEqual(copy);
  });
});

describe('parseStoredRecord', () => {
  it('reads a stored record and refuses another shape', () => {
    const rec = stored(full('x'));
    expect(parseStoredRecord(JSON.parse(JSON.stringify(rec)))).toEqual(rec);
    expect(parseStoredRecord({ tour: 'x' })).toBeNull();
    expect(parseStoredRecord(null)).toBeNull();
    expect(parseStoredRecord([])).toBeNull();
  });
});

describe('stripNul', () => {
  it('drops U+0000 from every text, in objects and arrays, and changes nothing else', () => {
    const out = stripNul({ a: 'x\u0000y', b: ['\u0000', 1, null], c: { 'k\u0000': 'v' }, d: true });
    expect(out).toEqual({ a: 'xy', b: ['', 1, null], c: { k: 'v' }, d: true });
  });
});
