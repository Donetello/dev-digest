import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import { ReviewRepository } from '../src/modules/reviews/repository.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const DONE = { status: 'done' as const, durationMs: 1, tokensIn: 0, tokensOut: 0, findingsCount: 0, grounding: '0/0 passed' };

d('ReviewRepository.transaction (Testcontainers pg)', () => {
  let pg: PgFixture;
  let repo: ReviewRepository;
  let workspaceId: string;
  let prId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    repo = new ReviewRepository(pg.handle.db);
    const [pr] = await pg.handle.db.select().from(t.pullRequests);
    workspaceId = pr!.workspaceId;
    prId = pr!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  const newRun = () => repo.createAgentRun({ workspaceId, agentId: null, prId, provider: 'openai', model: 'm' });
  const review = (runId: string) => ({
    workspaceId, prId, agentId: null, runId, kind: 'review' as const, verdict: 'approve', summary: 's', score: 100, model: 'm',
  });

  it('completeAgentRun reports whether the run was still running', async () => {
    const runId = await newRun();
    expect(await repo.completeAgentRun(runId, DONE)).toBe(true);

    const cancelled = await newRun();
    await repo.cancelRunIfRunning(cancelled);
    expect(await repo.completeAgentRun(cancelled, DONE)).toBe(false);
    const [row] = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.id, cancelled));
    expect(row!.status).toBe('cancelled');
  });

  it('a throw inside the transaction rolls back the review written in it', async () => {
    const runId = await newRun();
    await expect(
      repo.transaction(async (tx) => {
        await tx.insertReview(review(runId));
        throw new Error('lost the race to a cancel');
      }),
    ).rejects.toThrow('lost the race');
    const rows = await pg.handle.db.select().from(t.reviews).where(eq(t.reviews.runId, runId));
    expect(rows).toHaveLength(0);
  });

  it('commits review + status together on success', async () => {
    const runId = await newRun();
    await repo.transaction(async (tx) => {
      await tx.insertReview(review(runId));
      await tx.completeAgentRun(runId, DONE);
    });
    const rows = await pg.handle.db.select().from(t.reviews).where(eq(t.reviews.runId, runId));
    const [run] = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.id, runId));
    expect(rows).toHaveLength(1);
    expect(run!.status).toBe('done');
  });
});
