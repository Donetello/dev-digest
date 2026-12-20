import { describe, it, expect, beforeEach, vi } from 'vitest';
import type {
  CompletionResult,
  LLMProvider,
  ModelInfo,
  Review,
  StructuredRequest,
  StructuredResult,
} from '@devdigest/shared';
import { EvalRunService } from '../src/modules/eval/run-service.js';
import { AppError, ConfigError } from '../src/platform/errors.js';
import type { CaseRecord, Expectation } from '../src/modules/eval/domain/types.js';
import type { AgentForRun, EvalDeps } from '../src/modules/eval/ports.js';
import { MemoryEvalRepo } from './helpers/eval-memory-repo.js';

const WS = 'ws-1';
const DIFF = `diff --git a/src/a.ts b/src/a.ts
--- a/src/a.ts
+++ b/src/a.ts
@@ -10,3 +10,4 @@
 context line
+const key = "sk_live_TEST";
 more context
 tail
`;

const hit = {
  id: 'f',
  severity: 'CRITICAL' as const,
  category: 'security' as const,
  title: 'Hardcoded key',
  file: 'src/a.ts',
  start_line: 11,
  end_line: 11,
  rationale: 'r',
  confidence: 0.9,
};
const REVIEW: Review = { verdict: 'comment', summary: 's', score: 50, findings: [hit] };

class FakeLlm implements LLMProvider {
  readonly id = 'openrouter' as const;
  requests: StructuredRequest<Review>[] = [];
  /** When set, calls wait for this promise (per call index: `gates[i]`; otherwise `gate`). */
  gate?: Promise<void>;
  gates = new Map<number, Promise<void>>();
  async listModels(): Promise<ModelInfo[]> {
    return [];
  }
  async complete(): Promise<CompletionResult> {
    throw new Error('unused');
  }
  async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const i = this.requests.length;
    this.requests.push(req as unknown as StructuredRequest<Review>);
    await (this.gates.get(i) ?? this.gate);
    return {
      data: REVIEW as unknown as T,
      model: req.model,
      tokensIn: 1,
      tokensOut: 1,
      costUsd: 0.01,
      raw: '{}',
      attempts: 1,
    };
  }
  async embed(): Promise<number[][]> {
    return [];
  }
}

const gate = () => {
  let release!: () => void;
  const promise = new Promise<void>((r) => (release = r));
  return { promise, release };
};

const agent = (id: string, over: Partial<AgentForRun> = {}): AgentForRun => ({
  id,
  name: `Agent ${id}`,
  enabled: true,
  version: 4,
  provider: 'openrouter',
  model: 'model-x',
  strategy: 'single-pass',
  systemPrompt: `Prompt of ${id}`,
  ...over,
});

const expectation = (id: string): Expectation => ({
  id,
  kind: 'must_find',
  file: 'src/a.ts',
  start_line: 11,
  end_line: 11,
});

describe('EvalRunService', () => {
  let repo: MemoryEvalRepo;
  let llm: FakeLlm;
  let missingKeyFor: Set<string>;
  let service: EvalRunService;
  let logs: { obj: unknown; msg?: string }[];
  let n = 0;

  const addCase = (ownerId: string, kind: 'agent' | 'skill' = 'agent', name = `case-${++n}`): CaseRecord => {
    const c: CaseRecord = {
      id: `case-id-${n}`,
      workspaceId: WS,
      owner: { kind, id: ownerId },
      name,
      inputDiff: DIFF,
      prMeta: { title: 'Add config', description: 'desc' },
      expectations: [expectation(`e-${n}`)],
      source: { kind: 'manual', findingId: null, repo: null, prNumber: null },
      revision: 2,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    repo.cases.set(c.id, c);
    return c;
  };
  const addCases = (ownerId: string, count: number) => Array.from({ length: count }, () => addCase(ownerId));
  const settled = (runId: string) => vi.waitFor(() => expect(repo.runs.get(runId)!.status).not.toBe('running'));
  const code = async (p: Promise<unknown>) => {
    try {
      await p;
    } catch (e) {
      const err = e as AppError;
      return { code: err.code, status: err.statusCode };
    }
    throw new Error('expected a rejection');
  };

  beforeEach(() => {
    n = 0;
    repo = new MemoryEvalRepo();
    llm = new FakeLlm();
    missingKeyFor = new Set();
    logs = [];
    repo.agents.set('a1', agent('a1'));
    const deps: EvalDeps = {
      evalRepo: repo,
      git: {
        async diff() {
          throw new Error('git is not used');
        },
      },
      async llm(id) {
        if (missingKeyFor.has(id)) throw new ConfigError(`${id} key missing`);
        return llm;
      },
    };
    const push = (obj: unknown, msg?: string) => logs.push({ obj, msg });
    service = new EvalRunService(deps, { info: push, warn: push, error: push });
  });

  it('AC-27: trials 2 over 4 cases -> a running run with total 8 and the agent config', async () => {
    addCases('a1', 4);
    const gated = gate();
    llm.gate = gated.promise;
    const run = await service.start(WS, { kind: 'agent', id: 'a1' }, { trials: 2 });
    expect(run).toMatchObject({
      status: 'running',
      scope: 'full',
      trials: 2,
      agentVersion: 4,
      provider: 'openrouter',
      model: 'model-x',
      caseTrialsTotal: 8,
      caseTrialsCompleted: 0,
      ownerName: 'Agent a1',
      owner: { kind: 'agent', id: 'a1' },
      skillVersion: null,
      hostAgentId: null,
    });
    gated.release();
    await settled(run.id);
    expect(repo.runs.get(run.id)).toMatchObject({ status: 'done', caseTrialsCompleted: 8 });
  });

  it('AC-28: the snapshot equals the cases and the agent config at the start, and the dataset version', async () => {
    const cases = addCases('a1', 2);
    repo.datasets.set('agent:a1', 5);
    const gated = gate();
    llm.gate = gated.promise;
    const run = await service.start(WS, { kind: 'agent', id: 'a1' });
    expect(run.casesSnapshot).toEqual(
      cases.map((c) => ({
        id: c.id,
        revision: 2,
        name: c.name,
        input_diff: DIFF,
        pr_meta: c.prMeta,
        expectations: c.expectations,
      })),
    );
    expect(run).toMatchObject({ systemPrompt: 'Prompt of a1', strategy: 'single-pass', datasetVersion: 5, trials: 1 });
    // Later edits do not reach the stored snapshot.
    repo.cases.get(cases[0]!.id)!.expectations.push(expectation('late'));
    expect(run.casesSnapshot[0]!.expectations).toHaveLength(1);
    gated.release();
    await settled(run.id);
  });

  it('AC-31: starting a run writes only runs and results', async () => {
    addCases('a1', 1);
    const run = await service.start(WS, { kind: 'agent', id: 'a1' });
    await settled(run.id);
    expect(new Set(repo.writes)).toEqual(new Set(['insertRun', 'recordTrialResult', 'finishRun']));
  });

  it('AC-33: no cases -> 422 no_cases; AC-34: 51 cases -> 422 too_many_cases; no row stored', async () => {
    expect(await code(service.start(WS, { kind: 'agent', id: 'a1' }))).toEqual({ code: 'no_cases', status: 422 });
    addCases('a1', 51);
    expect(await code(service.start(WS, { kind: 'agent', id: 'a1' }))).toEqual({ code: 'too_many_cases', status: 422 });
    expect(repo.runs.size).toBe(0);
  });

  it('AC-35: a second start while the first waits -> 409; the owner is free again afterwards', async () => {
    addCases('a1', 1);
    const gated = gate();
    llm.gate = gated.promise;
    const first = await service.start(WS, { kind: 'agent', id: 'a1' });
    expect(await code(service.start(WS, { kind: 'agent', id: 'a1' }))).toEqual({
      code: 'eval_run_in_progress',
      status: 409,
    });
    expect(repo.runs.size).toBe(1);
    gated.release();
    await settled(first.id);
    await vi.waitFor(async () => {
      const again = await service.start(WS, { kind: 'agent', id: 'a1' });
      await settled(again.id);
    });
  });

  it('AC-35: two starts in the same tick -> exactly one passes', async () => {
    addCases('a1', 1);
    const gated = gate();
    llm.gate = gated.promise;
    const results = await Promise.allSettled([
      service.start(WS, { kind: 'agent', id: 'a1' }),
      service.start(WS, { kind: 'agent', id: 'a1' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(repo.runs.size).toBe(1);
    gated.release();
  });

  it('AC-35: a running row in the database (another process) also blocks a start', async () => {
    addCases('a1', 1);
    const other = new EvalRunService({ evalRepo: repo, git: { diff: async () => { throw new Error('x'); } }, llm: async () => llm }, {
      info() {},
      warn() {},
      error() {},
    });
    const gated = gate();
    llm.gate = gated.promise;
    await other.start(WS, { kind: 'agent', id: 'a1' });
    expect(await code(service.start(WS, { kind: 'agent', id: 'a1' }))).toMatchObject({ code: 'eval_run_in_progress' });
    expect(repo.runs.size).toBe(1);
    gated.release();
  });

  it('AC-36: no key for the provider -> 422 llm_key_missing and no run is stored', async () => {
    addCases('a1', 1);
    missingKeyFor.add('openrouter');
    expect(await code(service.start(WS, { kind: 'agent', id: 'a1' }))).toEqual({ code: 'llm_key_missing', status: 422 });
    expect(repo.runs.size).toBe(0);
    // and the owner is not left reserved
    missingKeyFor.clear();
    const run = await service.start(WS, { kind: 'agent', id: 'a1' });
    await settled(run.id);
  });

  it('AC-41: a single-case run has scope single_case, 1 trial, total 1; a foreign case is 404', async () => {
    const [first, second] = addCases('a1', 2);
    addCase('other-agent');
    const run = await service.start(WS, { kind: 'agent', id: 'a1' }, { trials: 3, caseId: second!.id });
    expect(run).toMatchObject({ scope: 'single_case', caseId: second!.id, trials: 1, caseTrialsTotal: 1 });
    expect(run.casesSnapshot.map((c) => c.id)).toEqual([second!.id]);
    await settled(run.id);
    expect(first).toBeDefined();
    expect(await code(service.start(WS, { kind: 'agent', id: 'a1' }, { caseId: 'case-id-3' }))).toEqual({
      code: 'not_found',
      status: 404,
    });
  });

  it('unknown agent or skill, or another workspace -> 404', async () => {
    expect((await code(service.start(WS, { kind: 'agent', id: 'nope' }))).status).toBe(404);
    expect((await code(service.start('other', { kind: 'agent', id: 'a1' }))).status).toBe(404);
    expect((await code(service.start(WS, { kind: 'skill', id: 'nope' }, { hostAgentId: 'a1' }))).status).toBe(404);
  });

  it('AC-62: five agents -> 1 started, 4 skipped with their reasons, 1 run stored', async () => {
    repo.agents.clear();
    repo.agents.set('ready', agent('ready'));
    repo.agents.set('off', agent('off', { enabled: false }));
    repo.agents.set('empty', agent('empty'));
    repo.agents.set('big', agent('big'));
    repo.agents.set('nokey', agent('nokey', { provider: 'anthropic' }));
    addCases('ready', 2);
    addCases('off', 1);
    addCases('big', 51);
    addCases('nokey', 1);
    missingKeyFor.add('anthropic');

    const out = await service.runAll(WS);
    expect(out.started.map((r) => [r.owner.id, r.trials])).toEqual([['ready', 1]]);
    expect(out.skipped).toEqual([
      { agentId: 'off', name: 'Agent off', reason: 'disabled' },
      { agentId: 'empty', name: 'Agent empty', reason: 'no_cases' },
      { agentId: 'big', name: 'Agent big', reason: 'too_many_cases' },
      { agentId: 'nokey', name: 'Agent nokey', reason: 'llm_key_missing' },
    ]);
    expect(repo.runs.size).toBe(1);
    await settled(out.started[0]!.id);
  });

  it('AC-62: an agent that already has a running run is skipped with `running`', async () => {
    addCases('a1', 1);
    const gated = gate();
    llm.gate = gated.promise;
    await service.start(WS, { kind: 'agent', id: 'a1' });
    const out = await service.runAll(WS);
    expect(out.started).toEqual([]);
    expect(out.skipped).toEqual([{ agentId: 'a1', name: 'Agent a1', reason: 'running' }]);
    gated.release();
  });

  it('AC-75: a skill run sends only that skill with the host\'s prompt, and stores both versions', async () => {
    repo.skills.set('s1', {
      id: 's1',
      name: 'Stripe rubric',
      type: 'rubric',
      version: 7,
      description: 'desc',
      body: 'Never allow live keys',
      enabled: false,
    });
    repo.agents.set('host', agent('host', { version: 9, systemPrompt: 'HOST PROMPT', model: 'host-model' }));
    // The host's own skill link must not be sent in a skill run.
    repo.links.set('host', [
      { enabled: true, skill: { id: 'x', name: 'Other skill', type: 'custom', version: 1, description: 'd', body: 'b', enabled: true } },
    ]);
    addCase('s1', 'skill');

    const run = await service.start(WS, { kind: 'skill', id: 's1' }, { hostAgentId: 'host' });
    expect(run).toMatchObject({
      owner: { kind: 'skill', id: 's1' },
      ownerName: 'Stripe rubric',
      hostAgentId: 'host',
      agentVersion: 9,
      skillVersion: 7,
      model: 'host-model',
      systemPrompt: 'HOST PROMPT',
    });
    await settled(run.id);
    const text = llm.requests[0]!.messages.map((m) => m.content).join('\n');
    expect(text).toContain('HOST PROMPT');
    expect(text).toContain('### Skill: Stripe rubric (rubric, v7)');
    expect(text).not.toContain('Other skill');
    expect(llm.requests[0]!.model).toBe('host-model');
  });

  it('an agent run sends the agent\'s enabled links to enabled skills, in order', async () => {
    const skill = (id: string, enabled: boolean) => ({
      id,
      name: `Skill ${id}`,
      type: 'custom',
      version: 1,
      description: 'd',
      body: `body ${id}`,
      enabled,
    });
    repo.links.set('a1', [
      { enabled: true, skill: skill('on', true) },
      { enabled: false, skill: skill('link-off', true) },
      { enabled: true, skill: skill('skill-off', false) },
    ]);
    addCases('a1', 1);
    const run = await service.start(WS, { kind: 'agent', id: 'a1' });
    await settled(run.id);
    const text = llm.requests[0]!.messages.map((m) => m.content).join('\n');
    expect(text).toContain('### Skill: Skill on');
    expect(text).not.toContain('Skill link-off');
    expect(text).not.toContain('Skill skill-off');
  });

  it('AC-86: cancelling a finished run -> 409 and the run is unchanged; another workspace -> 404', async () => {
    addCases('a1', 1);
    const run = await service.start(WS, { kind: 'agent', id: 'a1' });
    await settled(run.id);
    const before = { ...repo.runs.get(run.id)! };
    expect(await code(service.cancel(WS, run.id))).toEqual({ code: 'eval_run_not_running', status: 409 });
    expect(repo.runs.get(run.id)).toEqual(before);
    expect((await code(service.cancel('other', run.id))).status).toBe(404);
    expect((await code(service.cancel(WS, 'missing'))).status).toBe(404);
  });

  it('AC-87: a cancelled run has no metrics, keeps the stored result and its cost; the owner can start again', async () => {
    addCases('a1', 3);
    const second = gate();
    llm.gates.set(1, second.promise);
    const run = await service.start(WS, { kind: 'agent', id: 'a1' });
    await vi.waitFor(() => expect(repo.results).toHaveLength(1));

    const cancelled = await service.cancel(WS, run.id);
    expect(cancelled).toMatchObject({
      status: 'cancelled',
      recall: null,
      precision: null,
      groundingPassRate: null,
      costUsd: 0.01,
      casesPassed: 1,
      caseTrialsCompleted: 1,
    });
    expect(cancelled.finishedAt).not.toBeNull();
    expect(repo.results).toHaveLength(1);
    // The service computed the metrics from the stored results and wrote them after the guarded cancel.
    expect(cancelled).toMatchObject({ casesTotal: 3, casesError: 0, invalidCitations: 0 });
    expect(cancelled.durationMs).toBe(cancelled.finishedAt!.getTime() - cancelled.startedAt.getTime());
    expect(repo.runs.get(run.id)).toMatchObject({ costUsd: 0.01, casesPassed: 1, durationMs: cancelled.durationMs });
    expect(repo.writes.slice(-2)).toEqual(['cancelRun', 'setCancelledMetrics']);

    // The abandoned trial answers late: nothing is written for it.
    second.release();
    await new Promise((r) => setTimeout(r, 20));
    expect(repo.results).toHaveLength(1);
    expect(repo.runs.get(run.id)!.status).toBe('cancelled');

    const again = await service.start(WS, { kind: 'agent', id: 'a1' });
    await settled(again.id);
  });

  it('NFR-7: a cancelled run logs one end line with status, counts and duration, and no content', async () => {
    addCases('a1', 3);
    const second = gate();
    llm.gates.set(1, second.promise);
    const run = await service.start(WS, { kind: 'agent', id: 'a1' });
    await vi.waitFor(() => expect(repo.results).toHaveLength(1));
    await service.cancel(WS, run.id);
    second.release();
    await new Promise((r) => setTimeout(r, 20));

    const ends = logs.filter((l) => l.msg === 'eval: run finished');
    expect(ends).toHaveLength(1);
    expect(ends[0]!.obj).toEqual({
      runId: run.id,
      ownerKind: 'agent',
      ownerId: 'a1',
      status: 'cancelled',
      completed: 1,
      total: 3,
      durationMs: expect.any(Number),
    });
    expect(JSON.stringify(logs)).not.toContain('sk_live_TEST');
  });

  it('NFR-7: a run that crashes logs the same end line with status failed', async () => {
    addCases('a1', 2);
    vi.spyOn(repo, 'recordTrialResult').mockRejectedValueOnce(new Error('db down'));
    const run = await service.start(WS, { kind: 'agent', id: 'a1' });
    await settled(run.id);
    const ends = logs.filter((l) => l.msg === 'eval: run finished');
    expect(ends).toHaveLength(1);
    expect(ends[0]!.obj).toEqual({
      runId: run.id,
      ownerKind: 'agent',
      ownerId: 'a1',
      status: 'failed',
      completed: 0,
      total: 2,
      durationMs: expect.any(Number),
    });
  });

  it('reaper: every running run becomes failed with "Interrupted by server restart"', async () => {
    addCases('a1', 1);
    const gated = gate();
    llm.gate = gated.promise;
    const run = await service.start(WS, { kind: 'agent', id: 'a1' });
    expect(await service.reapStaleRuns()).toBe(1);
    expect(repo.runs.get(run.id)).toMatchObject({ status: 'failed', error: 'Interrupted by server restart' });
    expect(await service.reapStaleRuns()).toBe(0);
    gated.release();
  });

  it('logs a start line with ids and counts only', async () => {
    addCases('a1', 2);
    const run = await service.start(WS, { kind: 'agent', id: 'a1' });
    await settled(run.id);
    const started = logs.find((l) => l.msg === 'eval: run started')!;
    expect(started.obj).toEqual({
      runId: run.id,
      ownerKind: 'agent',
      ownerId: 'a1',
      scope: 'full',
      cases: 2,
      trials: 1,
      total: 2,
    });
    expect(JSON.stringify(logs)).not.toContain('sk_live_TEST');
  });
});
