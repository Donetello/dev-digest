import { and, asc, desc, eq, getTableColumns, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type {
  CiAgent,
  CiRepoRef,
  CiRunRecord,
  CiSkillLink,
  Installation,
  NewCiRun,
  NewInstallation,
} from './domain/types.js';
import type { CiRepo } from './ports.js';

type InstallationRow = typeof t.ciInstallations.$inferSelect;
type RunRow = typeof t.ciRuns.$inferSelect;

function toRun(row: RunRow): CiRunRecord {
  return {
    id: row.id,
    repo: row.repo,
    prNumber: row.prNumber,
    agentId: row.agentId,
    agentName: row.agentName,
    agentVersion: row.agentVersion,
    status: row.status,
    verdict: row.verdict,
    error: row.error,
    critical: row.critical,
    warning: row.warning,
    suggestion: row.suggestion,
    costUsd: row.costUsd,
    durationMs: row.durationMs,
    headSha: row.headSha,
    githubUrl: row.githubUrl,
    ranAt: row.ranAt,
  };
}

function toInstallation(row: InstallationRow, agentName: string): Installation {
  return {
    ...row,
    agentName,
    triggers: row.triggers as Installation['triggers'],
  };
}

export class CiRepository implements CiRepo {
  constructor(private readonly db: Db) {}

  async getAgent(workspaceId: string, agentId: string): Promise<CiAgent | undefined> {
    const [row] = await this.db
      .select()
      .from(t.agents)
      .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.id, agentId)));
    if (!row) return undefined;
    return {
      id: row.id,
      name: row.name,
      provider: row.provider,
      model: row.model,
      systemPrompt: row.systemPrompt,
      strategy: row.strategy,
      ciFailOn: row.ciFailOn,
      version: row.version,
    };
  }

  async listSkillLinks(agentId: string): Promise<CiSkillLink[]> {
    const rows = await this.db
      .select({ link: t.agentSkills, skill: t.skills })
      .from(t.agentSkills)
      .innerJoin(t.skills, eq(t.agentSkills.skillId, t.skills.id))
      .where(eq(t.agentSkills.agentId, agentId))
      .orderBy(asc(t.agentSkills.order), asc(t.skills.name));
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

  async getRepo(workspaceId: string, repoId: string): Promise<CiRepoRef | undefined> {
    const [row] = await this.db
      .select()
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, repoId)));
    if (!row) return undefined;
    return {
      id: row.id,
      owner: row.owner,
      name: row.name,
      fullName: row.fullName,
      defaultBranch: row.defaultBranch,
    };
  }

  async listInstallations(
    workspaceId: string,
    filter: { agentId?: string; repo?: string } = {},
  ): Promise<Installation[]> {
    const rows = await this.db
      .select({ ...getTableColumns(t.ciInstallations), agentName: t.agents.name })
      .from(t.ciInstallations)
      .innerJoin(t.agents, eq(t.ciInstallations.agentId, t.agents.id))
      .where(
        and(
          eq(t.ciInstallations.workspaceId, workspaceId),
          filter.agentId ? eq(t.ciInstallations.agentId, filter.agentId) : undefined,
          filter.repo ? eq(t.ciInstallations.repo, filter.repo) : undefined,
        ),
      )
      .orderBy(desc(t.ciInstallations.installedAt));
    return rows.map(({ agentName, ...row }) => toInstallation(row, agentName));
  }

  async saveInstallation(input: NewInstallation): Promise<Installation> {
    const [row] = await this.db
      .insert(t.ciInstallations)
      .values(input)
      .onConflictDoUpdate({
        target: [t.ciInstallations.agentId, t.ciInstallations.repo],
        set: { ...input, installedAt: new Date() },
      })
      .returning();
    const [agent] = await this.db
      .select({ name: t.agents.name })
      .from(t.agents)
      .where(eq(t.agents.id, row!.agentId));
    return toInstallation(row!, agent!.name);
  }

  async listRuns(workspaceId: string, opts: { agentId?: string; limit: number }): Promise<CiRunRecord[]> {
    const rows = await this.db
      .select()
      .from(t.ciRuns)
      .where(
        and(
          eq(t.ciRuns.workspaceId, workspaceId),
          opts.agentId ? eq(t.ciRuns.agentId, opts.agentId) : undefined,
        ),
      )
      .orderBy(desc(t.ciRuns.ranAt), desc(t.ciRuns.runAttempt))
      .limit(opts.limit);
    return rows.map(toRun);
  }

  async lastRuns(workspaceId: string, installationIds: string[]): Promise<Map<string, CiRunRecord>> {
    if (installationIds.length === 0) return new Map();
    const rows = await this.db
      .selectDistinctOn([t.ciRuns.ciInstallationId])
      .from(t.ciRuns)
      .where(
        and(eq(t.ciRuns.workspaceId, workspaceId), inArray(t.ciRuns.ciInstallationId, installationIds)),
      )
      .orderBy(t.ciRuns.ciInstallationId, desc(t.ciRuns.ranAt), desc(t.ciRuns.runAttempt));
    return new Map(rows.map((row) => [row.ciInstallationId!, toRun(row)]));
  }

  async knownRuns(workspaceId: string, repo: string, githubRunIds: string[]): Promise<Set<string>> {
    if (githubRunIds.length === 0) return new Set();
    const rows = await this.db
      .select({ id: t.ciRuns.githubRunId, attempt: t.ciRuns.runAttempt })
      .from(t.ciRuns)
      .where(
        and(
          eq(t.ciRuns.workspaceId, workspaceId),
          eq(t.ciRuns.repo, repo),
          inArray(t.ciRuns.githubRunId, githubRunIds),
        ),
      );
    return new Set(rows.map((r) => `${r.id}#${r.attempt}`));
  }

  async saveRuns(workspaceId: string, runs: NewCiRun[]): Promise<number> {
    return this.db.transaction(async (tx) => {
      let added = 0;
      for (const run of runs) {
        const [inserted] = await tx
          .insert(t.ciRuns)
          .values({
            workspaceId,
            ciInstallationId: run.installationId,
            agentId: run.agentId,
            repo: run.repo,
            agentSlug: run.agentSlug,
            agentName: run.agentName,
            agentVersion: run.agentVersion,
            prNumber: run.prNumber,
            headSha: run.headSha,
            githubRunId: run.githubRunId,
            runAttempt: run.runAttempt,
            ranAt: run.ranAt,
            status: run.status,
            verdict: run.verdict,
            error: run.error,
            critical: run.critical,
            warning: run.warning,
            suggestion: run.suggestion,
            durationMs: run.durationMs,
            costUsd: run.costUsd,
            githubUrl: run.githubUrl,
          })
          .onConflictDoNothing()
          .returning({ id: t.ciRuns.id });
        // Stored already (a concurrent refresh): no second agent run either.
        if (!inserted) continue;
        const [agentRun] = await tx
          .insert(t.agentRuns)
          .values({
            workspaceId,
            agentId: run.agentId,
            agentName: run.agentName,
            prId: null,
            ranAt: run.ranAt,
            provider: 'openrouter',
            model: run.model,
            durationMs: run.durationMs,
            tokensIn: run.tokensIn,
            tokensOut: run.tokensOut,
            costUsd: run.costUsd,
            costSource: run.costSource,
            status: run.status === 'failed' ? 'failed' : 'done',
            error: run.error,
            source: 'ci',
            findingsCount: run.critical + run.warning + run.suggestion,
            grounding: run.grounding,
            score: run.score,
            blockers: run.blockers,
          })
          .returning({ id: t.agentRuns.id });
        await tx.insert(t.runTraces).values({ runId: agentRun!.id, trace: run.trace });
        await tx.update(t.ciRuns).set({ agentRunId: agentRun!.id }).where(eq(t.ciRuns.id, inserted.id));
        added++;
      }
      return added;
    });
  }
}
