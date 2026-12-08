import { eq } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';

/**
 * Status of one agent run: `running | done | failed | cancelled`, `null` when
 * the column is empty, `undefined` when there is no such row.
 */
export async function getRunStatus(db: Db, runId: string): Promise<string | null | undefined> {
  const [row] = await db
    .select({ status: t.agentRuns.status })
    .from(t.agentRuns)
    .where(eq(t.agentRuns.id, runId));
  return row ? row.status : undefined;
}
