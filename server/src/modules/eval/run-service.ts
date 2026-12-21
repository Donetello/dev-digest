import { EVAL_LIMITS } from '@devdigest/shared';
import { AppError, ConfigError, NotFoundError } from '../../platform/errors.js';
import { activeSkillLinks, evalSkillBlock } from './domain/prompt.js';
import { aggregateRun, cancelledRunValues } from './domain/scoring.js';
import type { CaseSnapshot, Owner, RunRecord } from './domain/types.js';
import type { AgentForRun, EvalDeps, Log } from './ports.js';
import { EvalRunExecutor } from './run-executor.js';

export interface StartInput {
  trials?: number;
  caseId?: string;
  /** Required for a skill run: the agent whose prompt, model and strategy carry the skill. */
  hostAgentId?: string;
}

export type SkipReason = 'disabled' | 'no_cases' | 'running' | 'too_many_cases' | 'llm_key_missing';

export interface RunAllResult {
  started: RunRecord[];
  skipped: { agentId: string; name: string; reason: SkipReason }[];
}

const ownerKey = (o: Owner) => `${o.kind}:${o.id}`;

/**
 * Starts, cancels and reaps eval runs. One instance per Fastify plugin holds the in-memory state:
 * the owners with a run in this process and the cancel flags. The run itself is executed by
 * `EvalRunExecutor` in the API process (not by the job runner: its 120 s limit is too short).
 */
export class EvalRunService {
  /** Owner key -> id of its run in this process ('' while the start is being prepared). */
  private reserved = new Map<string, string>();
  private cancelled = new Set<string>();
  private executor: EvalRunExecutor;

  constructor(
    private deps: EvalDeps,
    private log: Log,
  ) {
    this.executor = new EvalRunExecutor(deps, log);
  }

  private get repo() {
    return this.deps.evalRepo;
  }

  async start(workspaceId: string, owner: Owner, input: StartInput = {}): Promise<RunRecord> {
    // Reserved before the first await: a double click cannot pass this point twice.
    const key = ownerKey(owner);
    if (this.reserved.has(key)) throw inProgress();
    this.reserved.set(key, '');
    try {
      return await this.prepareAndLaunch(workspaceId, owner, input, key);
    } catch (err) {
      this.reserved.delete(key);
      throw err;
    }
  }

  private async prepareAndLaunch(workspaceId: string, owner: Owner, input: StartInput, key: string) {
    const repo = this.repo;

    // 2. The agent, or the skill with its host agent.
    let host: AgentForRun | undefined;
    let ownerName: string;
    let skillBlocks: string[];
    let skillVersion: number | null = null;
    if (owner.kind === 'agent') {
      host = await repo.agentForRun(workspaceId, owner.id);
      if (!host) throw new NotFoundError('Agent not found');
      ownerName = host.name;
      skillBlocks = activeSkillLinks(await repo.skillLinksOf(host.id)).map((l) => evalSkillBlock(l.skill));
    } else {
      const skill = await repo.skillForRun(workspaceId, owner.id);
      if (!skill) throw new NotFoundError('Skill not found');
      host = input.hostAgentId ? await repo.agentForRun(workspaceId, input.hostAgentId) : undefined;
      if (!host) throw new NotFoundError('Host agent not found');
      ownerName = skill.name;
      skillVersion = skill.version;
      // The skill under test is sent as the only skill, even when it is disabled.
      skillBlocks = [evalSkillBlock(skill)];
    }

    // 3. Cases.
    const all = await repo.listCases(workspaceId, owner);
    let chosen = all;
    let scope: RunRecord['scope'] = 'full';
    let trials = input.trials ?? 1;
    if (input.caseId) {
      const one = all.find((c) => c.id === input.caseId);
      if (!one) throw new NotFoundError('Case not found');
      chosen = [one];
      scope = 'single_case';
      trials = 1;
    } else if (all.length === 0) {
      throw new AppError('no_cases', 'Add at least one case before running', 422);
    } else if (all.length > EVAL_LIMITS.maxCasesPerRun) {
      throw new AppError(
        'too_many_cases',
        `A run holds at most ${EVAL_LIMITS.maxCasesPerRun} cases; this owner has ${all.length}`,
        422,
      );
    }

    // 4. A running row of the owner (another process, or a run the reaper has not met).
    if (await repo.hasRunningRun(owner)) throw inProgress();

    // 5. The provider key. No key -> no row.
    let llm;
    try {
      llm = await this.deps.llm(host.provider);
    } catch (err) {
      if (err instanceof ConfigError) {
        throw new AppError('llm_key_missing', `No API key is configured for ${host.provider}`, 422);
      }
      throw err;
    }

    // 7. Insert the run with a snapshot of the cases and of the config.
    const snapshot: CaseSnapshot[] = chosen.map((c) =>
      structuredClone({
        id: c.id,
        revision: c.revision,
        name: c.name,
        input_diff: c.inputDiff,
        pr_meta: c.prMeta,
        expectations: c.expectations,
      }),
    );
    const run = await repo.insertRun({
      workspaceId,
      owner,
      hostAgentId: owner.kind === 'skill' ? host.id : null,
      ownerName,
      scope,
      caseId: scope === 'single_case' ? chosen[0]!.id : null,
      trials,
      agentVersion: host.version,
      skillVersion,
      config: {
        provider: host.provider,
        model: host.model,
        strategy: host.strategy,
        systemPrompt: host.systemPrompt,
      },
      datasetVersion: await repo.datasetVersion(owner),
      casesSnapshot: snapshot,
      caseTrialsTotal: snapshot.length * trials,
    });
    this.log.info(
      {
        runId: run.id,
        ownerKind: owner.kind,
        ownerId: owner.id,
        scope,
        cases: snapshot.length,
        trials,
        total: run.caseTrialsTotal,
      },
      'eval: run started',
    );

    this.reserved.set(key, run.id);
    void this.executor
      .execute(run, { llm, skillBlocks, isCancelled: () => this.cancelled.has(run.id) })
      .catch(async (err: unknown) => {
        this.log.error({ runId: run.id, code: err instanceof Error ? err.name : 'Error' }, 'eval: run crashed');
        await this.failRun(run, err).catch(() => {});
      })
      .finally(() => {
        // A cancelled run may already have handed its owner to a newer run: release only our own.
        if (this.reserved.get(key) === run.id) this.reserved.delete(key);
        this.cancelled.delete(run.id);
      });

    return run;
  }

  private async failRun(run: RunRecord, err: unknown): Promise<void> {
    const results = await this.repo.listResults(run.id);
    const agg = aggregateRun(results, run.trials);
    const durationMs = Date.now() - run.startedAt.getTime();
    const applied = await this.repo.finishRun(run.id, {
      status: 'failed',
      error: err instanceof Error && err.message ? err.message.slice(0, 500) : 'Run failed',
      recall: null,
      precision: null,
      groundingPassRate: null,
      invalidCitations: agg.invalid_citations,
      unlabelled: agg.unlabelled,
      casesTotal: run.casesSnapshot.length,
      casesPassed: agg.cases_passed,
      casesError: agg.cases_error,
      costUsd: null,
      durationMs,
      finishedAt: new Date(),
    });
    if (applied) {
      this.log.info(
        {
          runId: run.id,
          ownerKind: run.owner.kind,
          ownerId: run.owner.id,
          status: 'failed',
          completed: results.length,
          total: run.caseTrialsTotal,
          durationMs,
        },
        'eval: run finished',
      );
    }
  }

  /** Stop a running run: no further case trial starts, the one in flight is not scored. */
  async cancel(workspaceId: string, runId: string): Promise<RunRecord> {
    const run = await this.repo.getRun(workspaceId, runId);
    if (!run) throw new NotFoundError('Run not found');
    const stopped = await this.repo.cancelRun(workspaceId, runId);
    if (!stopped) throw new AppError('eval_run_not_running', 'This run is not running', 409);
    // No result can be written any more (recordTrialResult needs `running`): the counts are final.
    const results = await this.repo.listResults(runId);
    const cancelled =
      (await this.repo.setCancelledMetrics(runId, {
        ...cancelledRunValues(results, stopped.trials),
        casesTotal: stopped.casesTotal,
        durationMs: (stopped.finishedAt ?? new Date()).getTime() - stopped.startedAt.getTime(),
      })) ?? stopped;
    this.cancelled.add(runId);
    // The owner may start a new run at once; the abandoned trial's outcome is ignored.
    if (this.reserved.get(ownerKey(run.owner)) === runId) this.reserved.delete(ownerKey(run.owner));
    // Same end-line shape as the executor's `done` line (NFR-7): ids, status, counts, duration.
    this.log.info(
      {
        runId,
        ownerKind: run.owner.kind,
        ownerId: run.owner.id,
        status: 'cancelled',
        completed: cancelled.caseTrialsCompleted,
        total: cancelled.caseTrialsTotal,
        durationMs: cancelled.durationMs ?? Date.now() - run.startedAt.getTime(),
      },
      'eval: run finished',
    );
    return cancelled;
  }

  /** One full run with 1 trial for every agent that can start; the others are skipped with a reason. */
  async runAll(workspaceId: string): Promise<RunAllResult> {
    const result: RunAllResult = { started: [], skipped: [] };
    for (const agent of await this.repo.listAgents(workspaceId)) {
      const owner: Owner = { kind: 'agent', id: agent.id };
      const skip = (reason: SkipReason) => result.skipped.push({ agentId: agent.id, name: agent.name, reason });
      if (!agent.enabled) {
        skip('disabled');
        continue;
      }
      const count = (await this.repo.listCases(workspaceId, owner)).length;
      if (count === 0) {
        skip('no_cases');
        continue;
      }
      if (count > EVAL_LIMITS.maxCasesPerRun) {
        skip('too_many_cases');
        continue;
      }
      try {
        result.started.push(await this.start(workspaceId, owner, { trials: 1 }));
      } catch (err) {
        if (err instanceof AppError && err.code === 'eval_run_in_progress') skip('running');
        else if (err instanceof AppError && err.code === 'llm_key_missing') skip('llm_key_missing');
        else throw err;
      }
    }
    return result;
  }

  /** At boot: a `running` row has no executor in this process any more. */
  async reapStaleRuns(): Promise<number> {
    return this.repo.failRunning('Interrupted by server restart');
  }
}

const inProgress = () =>
  new AppError('eval_run_in_progress', 'A run of this agent or skill is already running', 409);
