import { z } from 'zod';
import { PrBrief, type BriefOutdatedReason } from '@devdigest/shared';

/**
 * The stored brief of a PR (one per PR) and the reasons it is out of date (AC-40). Pure.
 * The JSON of the table `pr_brief` is `{ brief, facts_at }`; `facts_at` is the time the facts were read.
 */

export interface StoredBrief {
  brief: PrBrief;
  factsAt: string;
}

const StoredJson = z.object({ brief: PrBrief, facts_at: z.string() });
export type StoredBriefJson = z.infer<typeof StoredJson>;

/** JSON of another shape is no brief. */
export function parseStoredBrief(json: unknown): StoredBrief | null {
  const parsed = StoredJson.safeParse(json);
  return parsed.success ? { brief: parsed.data.brief, factsAt: parsed.data.facts_at } : null;
}

export function toStoredJson(record: StoredBrief): StoredBriefJson {
  return { brief: record.brief, facts_at: record.factsAt };
}

/**
 * Why the brief is out of date: the head commit differs, an Intent was derived, or a review ended, each after
 * the facts were collected. Dismissing a finding counts for nothing.
 */
export function outdatedReasons(
  stored: StoredBrief,
  now: { headSha: string; intentUpdatedAt: Date | null; lastReviewAt: Date | null },
): BriefOutdatedReason[] {
  const factsAt = new Date(stored.factsAt).getTime();
  const reasons: BriefOutdatedReason[] = [];
  if (now.headSha !== stored.brief.head_sha) reasons.push('new_commits');
  if (now.intentUpdatedAt !== null && now.intentUpdatedAt.getTime() > factsAt) reasons.push('new_intent');
  if (now.lastReviewAt !== null && now.lastReviewAt.getTime() > factsAt) reasons.push('new_review');
  return reasons;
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
