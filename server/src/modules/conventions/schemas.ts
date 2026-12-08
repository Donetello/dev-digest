/**
 * Conventions — request schemas and DTO mappers (presentation ring).
 * The body is derived from the shared `UpdateConventionInput` contract, with the domain's limit added.
 */
import { z } from 'zod';
import { UpdateConventionInput, type ConventionCandidate, type ConventionList } from '@devdigest/shared';
import { CONVENTION_LIMITS, type ConventionRecord } from './domain.js';
import type { ConventionListResult } from './service.js';

/** PATCH: the rule is collapsed to one line first, then must be 1..500 chars. */
export const UpdateConventionBody = UpdateConventionInput.extend({
  rule: z
    .string()
    .transform((s) => s.replace(/\s+/g, ' ').trim())
    .pipe(z.string().min(1).max(CONVENTION_LIMITS.ruleMax))
    .optional(),
});
export type UpdateConventionBody = z.infer<typeof UpdateConventionBody>;

export function toConventionDto(c: ConventionRecord): ConventionCandidate {
  return {
    id: c.id,
    rule: c.rule,
    evidence_path: c.evidencePath,
    evidence_snippet: c.evidenceSnippet,
    confidence: c.confidence,
    accepted: c.accepted,
    rejected: c.rejected,
    category: c.category,
    evidence_start_line: c.evidenceStartLine,
    evidence_end_line: c.evidenceEndLine,
  };
}

export function toConventionListDto(r: ConventionListResult): ConventionList {
  return {
    candidates: r.candidates.map(toConventionDto),
    last_scan_at: r.lastScanAt?.toISOString() ?? null,
    ...(r.scan ? { scan: r.scan } : {}),
  };
}
