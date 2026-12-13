import { z } from 'zod';

/** `/repos/:id/pulls/:number` — a uuid repo and a positive PR number. */
export const PullNumberParams = z.object({
  id: z.string().uuid(),
  number: z.coerce.number().int().positive(),
});
export type PullNumberParams = z.infer<typeof PullNumberParams>;

/** `GET /repos/:id/pulls/:number` response: just enough to address the PR by id. */
export const PullRefResponse = z.object({
  id: z.string().uuid(),
  number: z.number().int(),
});
export type PullRefResponse = z.infer<typeof PullRefResponse>;
