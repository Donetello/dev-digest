import { z } from 'zod';
import { OnboardingFailure, OnboardingGeneration, OnboardingTour } from '@devdigest/shared';

/**
 * The stored record of a repository (one per repository): the tour on screen, the usage of the last
 * generation that ended, and the failure of the last one whose result was not stored.
 */

export const TourRecordSchema = z.object({
  tour: OnboardingTour.nullable(),
  last_generation: OnboardingGeneration,
  last_failure: OnboardingFailure.nullable(),
});
export type TourRecord = z.infer<typeof TourRecordSchema>;

/** A stored JSON of another shape is no record. */
export function parseStoredRecord(json: unknown): TourRecord | null {
  const parsed = TourRecordSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

/**
 * The record after a generation ended (AC-13, AC-42, AC-45, AC-46). A full tour is stored; a skeleton is stored
 * only while no full tour is; an internal error stores nothing but the usage and the failure.
 */
export function nextRecord(
  stored: TourRecord | null,
  ended: { generation: OnboardingGeneration; result: OnboardingTour | 'internal' },
): TourRecord {
  const { generation, result } = ended;
  if (result === 'internal') {
    return { tour: stored?.tour ?? null, last_generation: generation, last_failure: { reason: 'internal', at: generation.at } };
  }
  if (result.kind === 'full' || stored?.tour?.kind !== 'full') {
    return { tour: result, last_generation: generation, last_failure: null };
  }
  return {
    tour: stored.tour,
    last_generation: generation,
    last_failure: { reason: result.skeleton_reason ?? 'internal', at: generation.at },
  };
}

/** `jsonb` refuses the character U+0000: it is dropped from every text of the record. */
export function stripNul<T>(value: T): T {
  if (typeof value === 'string') return value.replace(/\u0000/g, '') as T;
  if (Array.isArray(value)) return value.map((v: unknown) => stripNul(v)) as T;
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k.replace(/\u0000/g, ''), stripNul(v)])) as T;
  }
  return value;
}
