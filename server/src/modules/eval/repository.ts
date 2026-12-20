import { and, asc, desc, eq, getTableColumns, gte, inArray, isNotNull, lte, ne, sql } from 'drizzle-orm';
import type { Db, DbOrTx } from '../../db/client.js';
import * as t from '../../db/schema.js';
import { NameTakenError } from './domain/errors.js';
import { cancelledRunValues } from './domain/scoring.js';
import type { CaseRecord, Owner, RunRecord, TrialResultRecord } from './domain/types.js';
import type {
  AgentForRun,
  AgentSkillLink,
  CaseContentPatch,
  DashboardAgentRow,
  EvalRepo,
  FindingForDraft,
  NewCase,
  NewRun,
  RunFinish,
  SkillForRun,
} from './ports.js';

type CaseRow = typeof t.evalCases.$inferSelect;
type RunRow = typeof t.evalRuns.$inferSelect;
type ResultRow = typeof t.evalCaseResults.$inferSelect;

const ownerOf = (row: { agentId: string | null; skillId: string | null }): Owner =>
  row.agentId ? { kind: 'agent', id: row.agentId } : { kind: 'skill', id: row.skillId! };

function toCase(row: CaseRow): CaseRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    owner: ownerOf(row),
    name: row.name,
    inputDiff: row.inputDiff,
    prMeta: row.prMeta,
    expectations: row.expectations,
    source: {
      kind: row.sourceKind,
      findingId: row.sourceFindingId,
      repo: row.sourceRepo,
      prNumber: row.sourcePrNumber,
    },
    revision: row.revision,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Every run column but the two heavy ones (list and dashboard reads do not need them). */
const { casesSnapshot: _snapshotCol, systemPrompt: _promptCol, ...lightRunColumns } = getTableColumns(t.evalRuns);
type LightRunRow = Omit<RunRow, 'casesSnapshot' | 'systemPrompt'> &
  Partial<Pick<RunRow, 'casesSnapshot' | 'systemPrompt'>>;

function toRun(row: LightRunRow): RunRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    owner: ownerOf(row),
    hostAgentId: row.hostAgentId,
    ownerName: row.ownerName,
    scope: row.scope,
    caseId: row.caseId,
    status: row.status,
    error: row.error,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    trials: row.trials,
    agentVersion: row.agentVersion,
    skillVersion: row.skillVersion,
    provider: row.provider as RunRecord['provider'],
    model: row.model,
    strategy: row.strategy as RunRecord['strategy'],
    systemPrompt: row.systemPrompt ?? '',
    datasetVersion: row.datasetVersion,
    casesSnapshot: row.casesSnapshot ?? [],
    caseTrialsTotal: row.caseTrialsTotal,
    caseTrialsCompleted: row.caseTrialsCompleted,
    recall: row.recall,
    precision: row.precision,
    groundingPassRate: row.groundingPassRate,
    invalidCitations: row.invalidCitations,
    unlabelled: row.unlabelled,
    casesTotal: row.casesTotal,
    casesPassed: row.casesPassed,
    casesError: row.casesError,
    costUsd: row.costUsd,
    durationMs: row.durationMs,
  };
}

function toResult(row: ResultRow): TrialResultRecord {
  return {
    runId: row.runId,
    caseId: row.caseId,
    caseRevision: row.caseRevision,
    trial: row.trial,
    status: row.status,
    error: row.error,
    grounded: row.grounded,
    dropped: row.dropped,
    foundExpectationIds: row.foundExpectationIds,
    returned: row.returned,
    mustFindTotal: row.mustFindTotal,
    mustFindFound: row.mustFindFound,
    tp: row.tp,
    violations: row.violations,
    unlabelled: row.unlabelled,
    durationMs: row.durationMs,
    costUsd: row.costUsd,
    finishedAt: row.finishedAt,
  };
}

/** Postgres unique violation, bare or wrapped by drizzle (`cause`). */
function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === '23505' || e?.cause?.code === '23505';
}

/**
 * Data access of the eval pipeline: cases, dataset counters, runs and per-case-trial results.
 * The only place with Drizzle for it; it also reads the foreign tables (findings, agents, skills)
 * it needs, so the module imports no sibling module. Implements `EvalRepo`.
 */
export class EvalRepository implements EvalRepo {
  constructor(private db: Db) {}

  // ------------------------------------------------------------ cases and dataset

  async ownerExists(workspaceId: string, owner: Owner): Promise<boolean> {
    const rows =
      owner.kind === 'agent'
        ? await this.db
            .select({ id: t.agents.id })
            .from(t.agents)
            .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.id, owner.id)))
        : await this.db
            .select({ id: t.skills.id })
            .from(t.skills)
            .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, owner.id)));
    return rows.length > 0;
  }

  async listCases(workspaceId: string, owner: Owner): Promise<CaseRecord[]> {
    const ownerCol = owner.kind === 'agent' ? t.evalCases.agentId : t.evalCases.skillId;
    const rows = await this.db
      .select()
      .from(t.evalCases)
      .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(ownerCol, owner.id)))
      .orderBy(asc(t.evalCases.createdAt), asc(t.evalCases.id));
    return rows.map(toCase);
  }

  async getCase(workspaceId: string, id: string): Promise<CaseRecord | undefined> {
    const [row] = await this.db
      .select()
      .from(t.evalCases)
      .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.id, id)));
    return row ? toCase(row) : undefined;
  }

  async datasetVersion(owner: Owner): Promise<number> {
    const col = owner.kind === 'agent' ? t.evalDatasets.agentId : t.evalDatasets.skillId;
    const [row] = await this.db
      .select({ version: t.evalDatasets.version })
      .from(t.evalDatasets)
      .where(eq(col, owner.id));
    return row?.version ?? 0;
  }

  /** Upsert the dataset row of an owner and add one to its version. */
  private async bumpDataset(tx: DbOrTx, owner: Owner): Promise<void> {
    if (owner.kind === 'agent') {
      await tx
        .insert(t.evalDatasets)
        .values({ agentId: owner.id, version: 1 })
        .onConflictDoUpdate({
          target: t.evalDatasets.agentId,
          set: { version: sql`${t.evalDatasets.version} + 1` },
        });
    } else {
      await tx
        .insert(t.evalDatasets)
        .values({ skillId: owner.id, version: 1 })
        .onConflictDoUpdate({
          target: t.evalDatasets.skillId,
          set: { version: sql`${t.evalDatasets.version} + 1` },
        });
    }
  }

  async createCase(input: NewCase): Promise<CaseRecord> {
    try {
      return await this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(t.evalCases)
          .values({
            workspaceId: input.workspaceId,
            agentId: input.owner.kind === 'agent' ? input.owner.id : null,
            skillId: input.owner.kind === 'skill' ? input.owner.id : null,
            name: input.name,
            inputDiff: input.inputDiff,
            prMeta: input.prMeta,
            expectations: input.expectations,
            sourceKind: input.source.kind,
            sourceFindingId: input.source.findingId,
            sourceRepo: input.source.repo,
            sourcePrNumber: input.source.prNumber,
          })
          .returning();
        await this.bumpDataset(tx, input.owner);
        return toCase(row!);
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new NameTakenError();
      throw err;
    }
  }

  async updateCase(workspaceId: string, id: string, patch: CaseContentPatch): Promise<CaseRecord | undefined> {
    try {
      return await this.db.transaction(async (tx) => {
        const [row] = await tx
          .update(t.evalCases)
          .set({
            name: patch.name,
            inputDiff: patch.inputDiff,
            prMeta: patch.prMeta,
            expectations: patch.expectations,
            revision: sql`${t.evalCases.revision} + 1`,
            updatedAt: new Date(),
          })
          .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.id, id)))
          .returning();
        if (!row) return undefined;
        await this.bumpDataset(tx, ownerOf(row));
        return toCase(row);
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new NameTakenError();
      throw err;
    }
  }

  async deleteCase(workspaceId: string, id: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .delete(t.evalCases)
        .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.id, id)))
        .returning();
      if (!row) return false;
      await this.bumpDataset(tx, ownerOf(row));
      return true;
    });
  }

  async lastResults(caseIds: string[]): Promise<Map<string, TrialResultRecord[]>> {
    const out = new Map<string, TrialResultRecord[]>();
    if (caseIds.length === 0) return out;
    // The newest finished run per case is picked in SQL (DISTINCT ON); only its trials are loaded.
    const newest = this.db
      .selectDistinctOn([t.evalCaseResults.caseId], {
        caseId: t.evalCaseResults.caseId,
        runId: t.evalCaseResults.runId,
      })
      .from(t.evalCaseResults)
      .innerJoin(t.evalRuns, eq(t.evalCaseResults.runId, t.evalRuns.id))
      .where(and(inArray(t.evalCaseResults.caseId, caseIds), ne(t.evalRuns.status, 'running')))
      .orderBy(
        t.evalCaseResults.caseId,
        desc(sql`coalesce(${t.evalRuns.finishedAt}, ${t.evalRuns.startedAt})`),
        desc(t.evalRuns.id),
      )
      .as('newest');
    const rows = await this.db
      .select({ result: t.evalCaseResults })
      .from(t.evalCaseResults)
      .innerJoin(
        newest,
        and(eq(t.evalCaseResults.caseId, newest.caseId), eq(t.evalCaseResults.runId, newest.runId)),
      )
      .orderBy(asc(t.evalCaseResults.trial));
    for (const { result } of rows) {
      const list = out.get(result.caseId);
      if (list) list.push(toResult(result));
      else out.set(result.caseId, [toResult(result)]);
    }
    return out;
  }

  // ------------------------------------------------------------ the draft from a finding

  async getFindingForDraft(workspaceId: string, findingId: string): Promise<FindingForDraft | undefined> {
    const [row] = await this.db
      .select({
        f: t.findings,
        reviewAgentId: t.reviews.agentId,
        pr: t.pullRequests,
        repoOwner: t.repos.owner,
        repoName: t.repos.name,
      })
      .from(t.findings)
      .innerJoin(t.reviews, eq(t.findings.reviewId, t.reviews.id))
      .innerJoin(t.pullRequests, eq(t.reviews.prId, t.pullRequests.id))
      .innerJoin(t.repos, eq(t.pullRequests.repoId, t.repos.id))
      .where(and(eq(t.findings.id, findingId), eq(t.reviews.workspaceId, workspaceId)));
    if (!row) return undefined;
    return {
      id: row.f.id,
      file: row.f.file,
      startLine: row.f.startLine,
      endLine: row.f.endLine,
      severity: row.f.severity,
      category: row.f.category,
      title: row.f.title,
      accepted: row.f.acceptedAt !== null,
      dismissed: row.f.dismissedAt !== null,
      reviewAgentId: row.reviewAgentId,
      pr: {
        id: row.pr.id,
        number: row.pr.number,
        title: row.pr.title,
        body: row.pr.body,
        base: row.pr.base,
        headSha: row.pr.headSha,
      },
      repo: { owner: row.repoOwner, name: row.repoName },
    };
  }

  async getAgentName(workspaceId: string, agentId: string) {
    const [row] = await this.db
      .select({ id: t.agents.id, name: t.agents.name })
      .from(t.agents)
      .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.id, agentId)));
    return row;
  }

  async prPatches(prId: string): Promise<{ path: string; patch: string | null }[]> {
    return this.db
      .select({ path: t.prFiles.path, patch: t.prFiles.patch })
      .from(t.prFiles)
      .where(eq(t.prFiles.prId, prId))
      .orderBy(asc(t.prFiles.path));
  }

  // ------------------------------------------------------------ runs

  async agentForRun(workspaceId: string, agentId: string): Promise<AgentForRun | undefined> {
    const [row] = await this.db
      .select()
      .from(t.agents)
      .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.id, agentId)));
    if (!row) return undefined;
    return {
      id: row.id,
      name: row.name,
      enabled: row.enabled,
      version: row.version,
      provider: row.provider,
      model: row.model,
      strategy: row.strategy,
      systemPrompt: row.systemPrompt,
    };
  }

  async skillForRun(workspaceId: string, skillId: string): Promise<SkillForRun | undefined> {
    const [row] = await this.db
      .select()
      .from(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, skillId)));
    if (!row) return undefined;
    return {
      id: row.id,
      name: row.name,
      type: row.type,
      version: row.version,
      description: row.description,
      body: row.body,
      enabled: row.enabled,
    };
  }

  async skillLinksOf(agentId: string): Promise<AgentSkillLink[]> {
    const rows = await this.db
      .select({ link: t.agentSkills, skill: t.skills })
      .from(t.agentSkills)
      .innerJoin(t.skills, eq(t.agentSkills.skillId, t.skills.id))
      .where(eq(t.agentSkills.agentId, agentId))
      .orderBy(asc(t.agentSkills.order));
    return rows.map(({ link, skill }) => ({
      enabled: link.enabled,
      skill: {
        id: skill.id,
        name: skill.name,
        type: skill.type,
        version: skill.version,
        description: skill.description,
        body: skill.body,
        enabled: skill.enabled,
      },
    }));
  }

  async listAgents(workspaceId: string) {
    return this.db
      .select({ id: t.agents.id, name: t.agents.name, enabled: t.agents.enabled })
      .from(t.agents)
      .where(eq(t.agents.workspaceId, workspaceId))
      .orderBy(asc(t.agents.createdAt), asc(t.agents.name));
  }

  async hasRunningRun(owner: Owner): Promise<boolean> {
    const col = owner.kind === 'agent' ? t.evalRuns.agentId : t.evalRuns.skillId;
    const rows = await this.db
      .select({ id: t.evalRuns.id })
      .from(t.evalRuns)
      .where(and(eq(col, owner.id), eq(t.evalRuns.status, 'running')))
      .limit(1);
    return rows.length > 0;
  }

  async insertRun(input: NewRun): Promise<RunRecord> {
    const [row] = await this.db
      .insert(t.evalRuns)
      .values({
        workspaceId: input.workspaceId,
        agentId: input.owner.kind === 'agent' ? input.owner.id : null,
        skillId: input.owner.kind === 'skill' ? input.owner.id : null,
        hostAgentId: input.hostAgentId,
        ownerName: input.ownerName,
        scope: input.scope,
        caseId: input.caseId,
        status: 'running',
        trials: input.trials,
        agentVersion: input.agentVersion,
        skillVersion: input.skillVersion,
        provider: input.config.provider,
        model: input.config.model,
        strategy: input.config.strategy,
        systemPrompt: input.config.systemPrompt,
        datasetVersion: input.datasetVersion,
        casesSnapshot: input.casesSnapshot,
        caseTrialsTotal: input.caseTrialsTotal,
        casesTotal: input.casesSnapshot.length,
      })
      .returning();
    return toRun(row!);
  }

  async getRun(workspaceId: string, runId: string): Promise<RunRecord | undefined> {
    const [row] = await this.db
      .select()
      .from(t.evalRuns)
      .where(and(eq(t.evalRuns.workspaceId, workspaceId), eq(t.evalRuns.id, runId)));
    return row ? toRun(row) : undefined;
  }

  async recordTrialResult(runId: string, r: TrialResultRecord): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const bumped = await tx
        .update(t.evalRuns)
        .set({ caseTrialsCompleted: sql`${t.evalRuns.caseTrialsCompleted} + 1` })
        .where(and(eq(t.evalRuns.id, runId), eq(t.evalRuns.status, 'running')))
        .returning({ id: t.evalRuns.id });
      if (bumped.length === 0) return false;
      await tx.insert(t.evalCaseResults).values({
        runId,
        caseId: r.caseId,
        caseRevision: r.caseRevision,
        trial: r.trial,
        status: r.status,
        error: r.error,
        grounded: r.grounded,
        dropped: r.dropped,
        foundExpectationIds: r.foundExpectationIds,
        returned: r.returned,
        mustFindTotal: r.mustFindTotal,
        mustFindFound: r.mustFindFound,
        tp: r.tp,
        violations: r.violations,
        unlabelled: r.unlabelled,
        durationMs: r.durationMs,
        costUsd: r.costUsd,
        finishedAt: r.finishedAt,
      });
      return true;
    });
  }

  async listResults(runId: string): Promise<TrialResultRecord[]> {
    const rows = await this.db
      .select()
      .from(t.evalCaseResults)
      .where(eq(t.evalCaseResults.runId, runId))
      .orderBy(asc(t.evalCaseResults.finishedAt), asc(t.evalCaseResults.trial));
    return rows.map(toResult);
  }

  async finishRun(runId: string, p: RunFinish): Promise<boolean> {
    const rows = await this.db
      .update(t.evalRuns)
      .set({
        status: p.status,
        error: p.error,
        recall: p.recall,
        precision: p.precision,
        groundingPassRate: p.groundingPassRate,
        invalidCitations: p.invalidCitations,
        unlabelled: p.unlabelled,
        casesTotal: p.casesTotal,
        casesPassed: p.casesPassed,
        casesError: p.casesError,
        costUsd: p.costUsd,
        durationMs: p.durationMs,
        finishedAt: p.finishedAt,
      })
      .where(and(eq(t.evalRuns.id, runId), eq(t.evalRuns.status, 'running')))
      .returning({ id: t.evalRuns.id });
    return rows.length > 0;
  }

  async cancelRun(workspaceId: string, runId: string): Promise<RunRecord | undefined> {
    return this.db.transaction(async (tx) => {
      const now = new Date();
      const [cancelled] = await tx
        .update(t.evalRuns)
        .set({ status: 'cancelled', finishedAt: now })
        .where(
          and(
            eq(t.evalRuns.workspaceId, workspaceId),
            eq(t.evalRuns.id, runId),
            eq(t.evalRuns.status, 'running'),
          ),
        )
        .returning();
      if (!cancelled) return undefined;
      // No result can be written any more (recordTrialResult needs `running`): the count is final.
      const results = (
        await tx
          .select()
          .from(t.evalCaseResults)
          .where(eq(t.evalCaseResults.runId, runId))
          .orderBy(asc(t.evalCaseResults.finishedAt), asc(t.evalCaseResults.trial))
      ).map(toResult);
      const [row] = await tx
        .update(t.evalRuns)
        .set({
          ...cancelledRunValues(results, cancelled.trials),
          casesTotal: cancelled.casesTotal,
          durationMs: now.getTime() - cancelled.startedAt.getTime(),
        })
        .where(eq(t.evalRuns.id, runId))
        .returning();
      return toRun(row!);
    });
  }

  async failRunning(error: string): Promise<number> {
    const rows = await this.db
      .update(t.evalRuns)
      .set({ status: 'failed', error, finishedAt: new Date() })
      .where(eq(t.evalRuns.status, 'running'))
      .returning({ id: t.evalRuns.id });
    return rows.length;
  }

  // ------------------------------------------------------------ reads

  async listRuns(workspaceId: string, owner: Owner, since?: Date): Promise<RunRecord[]> {
    const col = owner.kind === 'agent' ? t.evalRuns.agentId : t.evalRuns.skillId;
    const rows = await this.db
      .select(lightRunColumns)
      .from(t.evalRuns)
      .where(
        and(
          eq(t.evalRuns.workspaceId, workspaceId),
          eq(col, owner.id),
          eq(t.evalRuns.scope, 'full'),
          since ? gte(t.evalRuns.startedAt, since) : undefined,
        ),
      )
      .orderBy(desc(t.evalRuns.startedAt), desc(t.evalRuns.id));
    return rows.map(toRun);
  }

  async dashboardAgents(workspaceId: string): Promise<DashboardAgentRow[]> {
    const counts = await this.db
      .select({ agentId: t.evalCases.agentId, n: sql<number>`count(*)::int` })
      .from(t.evalCases)
      .where(and(eq(t.evalCases.workspaceId, workspaceId), isNotNull(t.evalCases.agentId)))
      .groupBy(t.evalCases.agentId);
    const byAgent = new Map(counts.map((c) => [c.agentId, c.n]));
    const agents = await this.db
      .select({ id: t.agents.id, name: t.agents.name, model: t.agents.model, enabled: t.agents.enabled })
      .from(t.agents)
      .where(eq(t.agents.workspaceId, workspaceId))
      .orderBy(asc(t.agents.createdAt), asc(t.agents.name));
    return agents.map((a) => ({ ...a, casesTotal: byAgent.get(a.id) ?? 0 }));
  }

  async doneRunsPerAgent(workspaceId: string, perAgent: number): Promise<RunRecord[]> {
    const ranked = this.db
      .select({
        id: t.evalRuns.id,
        rank: sql<number>`row_number() over (partition by ${t.evalRuns.agentId} order by ${t.evalRuns.startedAt} desc)`.as(
          'rank',
        ),
      })
      .from(t.evalRuns)
      .where(
        and(
          eq(t.evalRuns.workspaceId, workspaceId),
          eq(t.evalRuns.scope, 'full'),
          eq(t.evalRuns.status, 'done'),
          isNotNull(t.evalRuns.agentId),
        ),
      )
      .as('ranked');
    const rows = await this.db
      .select(lightRunColumns)
      .from(t.evalRuns)
      .innerJoin(ranked, eq(ranked.id, t.evalRuns.id))
      .where(lte(ranked.rank, perAgent))
      .orderBy(desc(t.evalRuns.startedAt), desc(t.evalRuns.id));
    return rows.map(toRun);
  }

  async recentRuns(workspaceId: string, limit: number): Promise<RunRecord[]> {
    const rows = await this.db
      .select(lightRunColumns)
      .from(t.evalRuns)
      .where(
        and(
          eq(t.evalRuns.workspaceId, workspaceId),
          eq(t.evalRuns.scope, 'full'),
          isNotNull(t.evalRuns.agentId),
        ),
      )
      .orderBy(desc(t.evalRuns.startedAt), desc(t.evalRuns.id))
      .limit(limit);
    return rows.map(toRun);
  }
}
