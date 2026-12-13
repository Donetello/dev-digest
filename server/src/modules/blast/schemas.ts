import { BlastRadiusResponse } from '@devdigest/shared';
import type { BlastView } from './domain.js';

/** `GET /pulls/:id/blast` response contract lives in vendor/shared (review-api.ts), next to the other PR DTOs. */
export { BlastRadiusResponse };

export function toBlastRadiusDto(view: BlastView): BlastRadiusResponse {
  return {
    changed_symbols: view.changedSymbols.map((s) => ({ name: s.name, file: s.file, kind: s.kind })),
    downstream: view.downstream.map((g) => ({
      symbol: g.symbol,
      callers: g.callers.map((c) => ({ name: c.name, file: c.file, line: c.line })),
      endpoints_affected: g.endpoints,
      crons_affected: g.crons,
    })),
    summary: view.summary,
    degraded: view.degraded,
    reason: view.reason,
    stats: view.stats,
    indexed_sha: view.indexedSha,
  };
}
