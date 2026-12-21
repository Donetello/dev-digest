import { randomUUID } from 'node:crypto';
import { NameTakenError } from '../../src/modules/eval/domain/errors.js';
import type {
  CaseRecord,
  Owner,
  RunRecord,
  TrialResultRecord,
} from '../../src/modules/eval/domain/types.js';
import type {
  AgentForRun,
  AgentSkillLink,
  CancelledMetrics,
  CaseContentPatch,
  EvalRepo,
  FindingForDraft,
  NewCase,
  NewRun,
  RunFinish,
  SkillForRun,
} from '../../src/modules/eval/ports.js';

const key = (o: Owner) => `${o.kind}:${o.id}`;

/** In-memory `EvalRepo` built from domain types (no table rows). Tests seed the public maps. */
export class MemoryEvalRepo implements EvalRepo {
  workspaceId = 'ws-1';
  cases = new Map<string, CaseRecord>();
  datasets = new Map<string, number>();
  runs = new Map<string, RunRecord>();
  results: TrialResultRecord[] = [];
  agents = new Map<string, AgentForRun>();
  skills = new Map<string, SkillForRun>();
  links = new Map<string, AgentSkillLink[]>();
  findings = new Map<string, FindingForDraft>();
  patches = new Map<string, { path: string; patch: string | null }[]>();
  /** Names of write methods in call order (to assert "nothing was written"). */
  writes: string[] = [];

  // ---- cases ----
  async ownerExists(workspaceId: string, owner: Owner) {
    if (workspaceId !== this.workspaceId) return false;
    return owner.kind === 'agent' ? this.agents.has(owner.id) : this.skills.has(owner.id);
  }
  async listCases(workspaceId: string, owner: Owner) {
    return [...this.cases.values()].filter(
      (c) => c.workspaceId === workspaceId && key(c.owner) === key(owner),
    );
  }
  async getCase(workspaceId: string, id: string) {
    const c = this.cases.get(id);
    return c && c.workspaceId === workspaceId ? c : undefined;
  }
  async datasetVersion(owner: Owner) {
    return this.datasets.get(key(owner)) ?? 0;
  }
  private bump(owner: Owner) {
    this.datasets.set(key(owner), (this.datasets.get(key(owner)) ?? 0) + 1);
  }
  private nameTaken(owner: Owner, name: string, exceptId?: string) {
    return [...this.cases.values()].some(
      (c) => c.id !== exceptId && key(c.owner) === key(owner) && c.name.toLowerCase() === name.toLowerCase(),
    );
  }
  async createCase(input: NewCase) {
    this.writes.push('createCase');
    if (this.nameTaken(input.owner, input.name)) throw new NameTakenError();
    const now = new Date();
    const c: CaseRecord = {
      id: randomUUID(),
      workspaceId: input.workspaceId,
      owner: input.owner,
      name: input.name,
      inputDiff: input.inputDiff,
      prMeta: input.prMeta,
      expectations: input.expectations,
      source: input.source,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    };
    this.cases.set(c.id, c);
    return c;
  }
  async updateCase(workspaceId: string, id: string, patch: CaseContentPatch) {
    this.writes.push('updateCase');
    const c = await this.getCase(workspaceId, id);
    if (!c) return undefined;
    if (this.nameTaken(c.owner, patch.name, id)) throw new NameTakenError();
    const next: CaseRecord = { ...c, ...patch, revision: c.revision + 1, updatedAt: new Date() };
    this.cases.set(id, next);
    return next;
  }
  async deleteCase(workspaceId: string, id: string) {
    this.writes.push('deleteCase');
    const c = await this.getCase(workspaceId, id);
    if (!c) return undefined;
    this.cases.delete(id);
    return c;
  }
  /** No rollback: tests that need atomicity use the real Postgres (`*.it.test.ts`). */
  async transaction<T>(fn: (repo: EvalRepo) => Promise<T>): Promise<T> {
    return fn(this);
  }
  async bumpDatasetVersion(owner: Owner) {
    this.writes.push('bumpDatasetVersion');
    this.bump(owner);
  }
  async lastResults(caseIds: string[]) {
    const out = new Map<string, TrialResultRecord[]>();
    for (const id of caseIds) {
      const finished = this.results
        .filter((r) => r.caseId === id && this.runs.get(r.runId)?.status !== 'running')
        .sort((a, b) => b.finishedAt.getTime() - a.finishedAt.getTime());
      if (finished.length === 0) continue;
      const runId = finished[0]!.runId;
      out.set(
        id,
        finished.filter((r) => r.runId === runId).sort((a, b) => a.trial - b.trial),
      );
    }
    return out;
  }

  // ---- draft ----
  async getFindingForDraft(workspaceId: string, findingId: string) {
    return workspaceId === this.workspaceId ? this.findings.get(findingId) : undefined;
  }
  async getAgentName(workspaceId: string, agentId: string) {
    const a = workspaceId === this.workspaceId ? this.agents.get(agentId) : undefined;
    return a ? { id: a.id, name: a.name } : undefined;
  }
  async prPatches(prId: string) {
    return this.patches.get(prId) ?? [];
  }

  // ---- runs ----
  async agentForRun(workspaceId: string, id: string) {
    return workspaceId === this.workspaceId ? this.agents.get(id) : undefined;
  }
  async skillForRun(workspaceId: string, id: string) {
    return workspaceId === this.workspaceId ? this.skills.get(id) : undefined;
  }
  async skillLinksOf(agentId: string) {
    return this.links.get(agentId) ?? [];
  }
  async listAgents(workspaceId: string) {
    if (workspaceId !== this.workspaceId) return [];
    return [...this.agents.values()].map((a) => ({ id: a.id, name: a.name, enabled: a.enabled }));
  }
  async hasRunningRun(owner: Owner) {
    return [...this.runs.values()].some((r) => key(r.owner) === key(owner) && r.status === 'running');
  }
  async insertRun(input: NewRun) {
    this.writes.push('insertRun');
    const run: RunRecord = {
      id: randomUUID(),
      workspaceId: input.workspaceId,
      owner: input.owner,
      hostAgentId: input.hostAgentId,
      ownerName: input.ownerName,
      scope: input.scope,
      caseId: input.caseId,
      status: 'running',
      error: null,
      startedAt: new Date(),
      finishedAt: null,
      trials: input.trials,
      agentVersion: input.agentVersion,
      skillVersion: input.skillVersion,
      ...input.config,
      datasetVersion: input.datasetVersion,
      casesSnapshot: input.casesSnapshot,
      caseTrialsTotal: input.caseTrialsTotal,
      caseTrialsCompleted: 0,
      recall: null,
      precision: null,
      groundingPassRate: null,
      invalidCitations: 0,
      unlabelled: 0,
      casesTotal: input.casesSnapshot.length,
      casesPassed: 0,
      casesError: 0,
      costUsd: null,
      durationMs: null,
    };
    this.runs.set(run.id, run);
    return { ...run };
  }
  async getRun(workspaceId: string, runId: string) {
    const r = this.runs.get(runId);
    return r && r.workspaceId === workspaceId ? { ...r } : undefined;
  }
  async recordTrialResult(runId: string, result: TrialResultRecord) {
    const run = this.runs.get(runId);
    if (!run || run.status !== 'running') return false;
    this.writes.push('recordTrialResult');
    this.results.push({ ...result, runId });
    run.caseTrialsCompleted += 1;
    return true;
  }
  async listResults(runId: string) {
    return this.results.filter((r) => r.runId === runId);
  }
  async finishRun(runId: string, p: RunFinish) {
    const run = this.runs.get(runId);
    if (!run || run.status !== 'running') return false;
    this.writes.push('finishRun');
    Object.assign(run, {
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
    });
    return true;
  }
  async cancelRun(workspaceId: string, runId: string) {
    const run = this.runs.get(runId);
    if (!run || run.workspaceId !== workspaceId || run.status !== 'running') return undefined;
    this.writes.push('cancelRun');
    Object.assign(run, { status: 'cancelled', finishedAt: new Date() });
    return { ...run };
  }
  async setCancelledMetrics(runId: string, v: CancelledMetrics) {
    const run = this.runs.get(runId);
    if (!run || run.status !== 'cancelled') return undefined;
    this.writes.push('setCancelledMetrics');
    Object.assign(run, v);
    return { ...run };
  }
  async listRuns(workspaceId: string, owner: Owner, since?: Date) {
    return this.newestFirst(
      [...this.runs.values()].filter(
        (r) =>
          r.workspaceId === workspaceId &&
          key(r.owner) === key(owner) &&
          r.scope === 'full' &&
          (!since || r.startedAt >= since),
      ),
    );
  }
  async dashboardAgents(workspaceId: string) {
    if (workspaceId !== this.workspaceId) return [];
    return [...this.agents.values()].map((a) => ({
      id: a.id,
      name: a.name,
      model: a.model,
      enabled: a.enabled,
      casesTotal: [...this.cases.values()].filter((c) => key(c.owner) === `agent:${a.id}`).length,
    }));
  }
  async doneRunsPerAgent(workspaceId: string, perAgent: number) {
    const seen = new Map<string, number>();
    return this.newestFirst(
      [...this.runs.values()].filter(
        (r) => r.workspaceId === workspaceId && r.owner.kind === 'agent' && r.scope === 'full' && r.status === 'done',
      ),
    ).filter((r) => {
      const n = (seen.get(r.owner.id) ?? 0) + 1;
      seen.set(r.owner.id, n);
      return n <= perAgent;
    });
  }
  async recentRuns(workspaceId: string, limit: number) {
    return this.newestFirst(
      [...this.runs.values()].filter(
        (r) => r.workspaceId === workspaceId && r.owner.kind === 'agent' && r.scope === 'full',
      ),
    ).slice(0, limit);
  }
  private newestFirst(runs: RunRecord[]) {
    return runs.map((r) => ({ ...r })).sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
  }

  async failRunning(error: string) {
    let n = 0;
    for (const run of this.runs.values()) {
      if (run.status !== 'running') continue;
      Object.assign(run, { status: 'failed', error, finishedAt: new Date() });
      n++;
    }
    return n;
  }
}
