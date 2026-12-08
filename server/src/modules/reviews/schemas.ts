import { z } from 'zod';
import { RunRequest } from '@devdigest/shared';

/**
 * Body of `POST /pulls/:id/review`, derived from the shared `RunRequest`.
 *
 * `agentId` addresses an `agents` row (uuid primary key): validated here so a
 * malformed id is a 422 at the boundary instead of a failed uuid cast in
 * Postgres. Both fields stay optional and a missing body is treated as `{}` —
 * "neither agentId nor all" is still answered by the service (400).
 */
export const RunReviewBody = z.preprocess(
  // A body-less POST reaches validation as null/undefined, not as `{}`.
  (body) => body ?? {},
  RunRequest.extend({ agentId: z.string().uuid().optional() }),
);
export type RunReviewBody = z.infer<typeof RunReviewBody>;
