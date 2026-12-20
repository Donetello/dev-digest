import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) console.warn('[eval-schema] Docker not available — skipping integration tests.');

d('eval tables', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let n = 0;

  const db = () => pg.handle.db;
  const newAgent = async () => {
    const [a] = await db()
      .insert(t.agents)
      .values({ workspaceId, name: `agent-${++n}`, provider: 'openai', model: 'm', systemPrompt: 'p' })
      .returning();
    return a!.id;
  };
  const newSkill = async () => {
    const [s] = await db()
      .insert(t.skills)
      .values({
        workspaceId,
        name: `skill-${++n}`,
        description: 'd',
        type: 'custom',
        source: 'manual',
        body: 'b',
      })
      .returning();
    return s!.id;
  };
  const caseRow = (owner: { agentId?: string; skillId?: string }, name: string, extra = {}) => ({
    workspaceId,
    ...owner,
    name,
    inputDiff: 'diff',
    prMeta: { title: 't', description: '' },
    expectations: [],
    sourceKind: 'manual' as const,
    ...extra,
  });
  const runRow = (owner: { agentId?: string; skillId?: string }) => ({
    workspaceId,
    ...owner,
    ownerName: 'o',
    scope: 'full' as const,
    status: 'running' as const,
    trials: 1,
    agentVersion: 1,
    provider: 'openai',
    model: 'm',
    strategy: 'single-pass',
    systemPrompt: 'p',
    datasetVersion: 0,
    casesSnapshot: [],
    caseTrialsTotal: 0,
  });

  beforeAll(async () => {
    pg = await startPg();
    const s = await seed(pg.handle.db);
    workspaceId = s.workspaceId;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  it('rejects a case with no owner and a case with two owners', async () => {
    const agentId = await newAgent();
    const skillId = await newSkill();
    await expect(db().insert(t.evalCases).values(caseRow({}, 'none'))).rejects.toThrow();
    await expect(db().insert(t.evalCases).values(caseRow({ agentId, skillId }, 'both'))).rejects.toThrow();
  });

  it('rejects two names of one agent that differ only in case, allows them for two agents', async () => {
    const a1 = await newAgent();
    const a2 = await newAgent();
    await db().insert(t.evalCases).values(caseRow({ agentId: a1 }, 'stripe-key-leak'));
    await expect(
      db().insert(t.evalCases).values(caseRow({ agentId: a1 }, 'Stripe-Key-Leak')),
    ).rejects.toThrow();
    await expect(
      db().insert(t.evalCases).values(caseRow({ agentId: a2 }, 'Stripe-Key-Leak')),
    ).resolves.toBeDefined();
  });

  it('deleting the agent removes its cases, dataset row and runs (AC-83)', async () => {
    const agentId = await newAgent();
    const [c] = await db().insert(t.evalCases).values(caseRow({ agentId }, 'c')).returning();
    await db().insert(t.evalDatasets).values({ agentId, version: 1 });
    const [run] = await db().insert(t.evalRuns).values(runRow({ agentId })).returning();
    await db().insert(t.evalCaseResults).values({
      runId: run!.id,
      caseId: c!.id,
      caseRevision: 1,
      trial: 1,
      status: 'passed',
      grounded: [],
      dropped: [],
      foundExpectationIds: [],
    });

    await db().delete(t.agents).where(eq(t.agents.id, agentId));

    expect(await db().select().from(t.evalCases).where(eq(t.evalCases.agentId, agentId))).toHaveLength(0);
    expect(await db().select().from(t.evalDatasets).where(eq(t.evalDatasets.agentId, agentId))).toHaveLength(0);
    expect(await db().select().from(t.evalRuns).where(eq(t.evalRuns.id, run!.id))).toHaveLength(0);
    expect(
      await db().select().from(t.evalCaseResults).where(eq(t.evalCaseResults.runId, run!.id)),
    ).toHaveLength(0);
  });

  it('deleting the skill removes its cases, dataset row and runs (AC-83)', async () => {
    const skillId = await newSkill();
    const hostId = await newAgent();
    await db().insert(t.evalCases).values(caseRow({ skillId }, 'c'));
    await db().insert(t.evalDatasets).values({ skillId, version: 1 });
    const [run] = await db()
      .insert(t.evalRuns)
      .values({ ...runRow({ skillId }), hostAgentId: hostId })
      .returning();

    await db().delete(t.skills).where(eq(t.skills.id, skillId));

    expect(await db().select().from(t.evalCases).where(eq(t.evalCases.skillId, skillId))).toHaveLength(0);
    expect(await db().select().from(t.evalDatasets).where(eq(t.evalDatasets.skillId, skillId))).toHaveLength(0);
    expect(await db().select().from(t.evalRuns).where(eq(t.evalRuns.id, run!.id))).toHaveLength(0);
  });

  it('deleting the host agent keeps the skill run with host_agent_id null', async () => {
    const skillId = await newSkill();
    const hostId = await newAgent();
    const [run] = await db()
      .insert(t.evalRuns)
      .values({ ...runRow({ skillId }), hostAgentId: hostId })
      .returning();
    await db().delete(t.agents).where(eq(t.agents.id, hostId));
    const [after] = await db().select().from(t.evalRuns).where(eq(t.evalRuns.id, run!.id));
    expect(after!.hostAgentId).toBeNull();
  });

  it('deleting the PR sets source_finding_id to null and keeps the case (AC-14)', async () => {
    const agentId = await newAgent();
    const [repo] = await db()
      .insert(t.repos)
      .values({ workspaceId, owner: 'o', name: 'eval-schema', fullName: 'o/eval-schema' })
      .returning();
    const [pr] = await db()
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number: 1,
        title: 't',
        author: 'a',
        branch: 'b',
        base: 'main',
        headSha: 'abc',
      })
      .returning();
    const [review] = await db()
      .insert(t.reviews)
      .values({ workspaceId, prId: pr!.id, kind: 'review' })
      .returning();
    const [finding] = await db()
      .insert(t.findings)
      .values({
        reviewId: review!.id,
        file: 'a.ts',
        startLine: 1,
        endLine: 1,
        severity: 'warning',
        category: 'bug',
        title: 't',
        rationale: 'r',
        confidence: 0.5,
      })
      .returning();
    const [c] = await db()
      .insert(t.evalCases)
      .values(caseRow({ agentId }, 'from-finding', { sourceKind: 'finding', sourceFindingId: finding!.id }))
      .returning();

    await db().delete(t.pullRequests).where(eq(t.pullRequests.id, pr!.id));

    const [after] = await db().select().from(t.evalCases).where(eq(t.evalCases.id, c!.id));
    expect(after).toBeDefined();
    expect(after!.sourceFindingId).toBeNull();
  });
});
