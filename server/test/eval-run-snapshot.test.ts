import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type {
  CompletionRequest,
  CompletionResult,
  LLMProvider,
  ModelInfo,
  Review,
  StructuredRequest,
  StructuredResult,
} from '@devdigest/shared';
import { EvalRunExecutor } from '../src/modules/eval/run-executor.js';
import { TRIAL_DEADLINE_MS } from '../src/modules/eval/domain/types.js';
import type { CaseSnapshot, Expectation, RunRecord } from '../src/modules/eval/domain/types.js';
import type { EvalDeps } from '../src/modules/eval/ports.js';
import { MemoryEvalRepo } from './helpers/eval-memory-repo.js';

const DIFF = `diff --git a/src/a.ts b/src/a.ts
--- a/src/a.ts
+++ b/src/a.ts
@@ -10,3 +10,4 @@
 context line
+const key = "sk_live_TEST";
 more context
 tail
`;
const OTHER_DIFF = DIFF.replace('sk_live_TEST', 'another_value');

const finding = (start: number, end: number, title = 'Hardcoded key') => ({
  id: 'f',
  severity: 'CRITICAL' as const,
  category: 'security' as const,
  title,
  file: 'src/a.ts',
  start_line: start,
  end_line: end,
  rationale: 'r',
  confidence: 0.9,
});
const review = (findings: ReturnType<typeof finding>[]): Review => ({
  verdict: 'comment',
  summary: 's',
  score: 50,
  findings,
});

type Handler = (req: StructuredRequest<Review>, index: number) => Promise<Review>;

/** A provider whose structured answers come from a handler; it records every request. */
class FakeLlm implements LLMProvider {
  readonly id = 'openrouter' as const;
  requests: StructuredRequest<Review>[] = [];
  other = 0;
  constructor(public handler: Handler) {}
  async listModels(): Promise<ModelInfo[]> {
    this.other++;
    return [];
  }
  async complete(_req: CompletionRequest): Promise<CompletionResult> {
    this.other++;
    throw new Error('complete is not used');
  }
  async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const index = this.requests.length;
    this.requests.push(req as unknown as StructuredRequest<Review>);
    const data = await this.handler(req as unknown as StructuredRequest<Review>, index);
    return {
      data: data as unknown as T,
      model: req.model,
      tokensIn: 1,
      tokensOut: 1,
      costUsd: 0.01,
      raw: '{}',
      attempts: 1,
    };
  }
  async embed(): Promise<number[][]> {
    this.other++;
    return [];
  }
}

const mustFind = (id: string, start = 11, end = 11): Expectation => ({
  id,
  kind: 'must_find',
  file: 'src/a.ts',
  start_line: start,
  end_line: end,
});

const snapshotCase = (id: string, over: Partial<CaseSnapshot> = {}): CaseSnapshot => ({
  id,
  revision: 1,
  name: id,
  input_diff: DIFF,
  pr_meta: { title: 'Add config', description: 'Adds the config file' },
  expectations: [mustFind(`${id}-e1`)],
  ...over,
});

const gate = () => {
  let release!: () => void;
  const promise = new Promise<void>((r) => (release = r));
  return { promise, release };
};

describe('EvalRunExecutor', () => {
  let repo: MemoryEvalRepo;
  let logs: { level: string; obj: unknown; msg?: string }[];
  let executor: EvalRunExecutor;
  let cancelled: boolean;

  const log = {
    info: (obj: unknown, msg?: string) => logs.push({ level: 'info', obj, msg }),
    warn: (obj: unknown, msg?: string) => logs.push({ level: 'warn', obj, msg }),
    error: (obj: unknown, msg?: string) => logs.push({ level: 'error', obj, msg }),
  };

  const startRun = (cases: CaseSnapshot[], over: { trials?: number; systemPrompt?: string } = {}): Promise<RunRecord> =>
    repo.insertRun({
      workspaceId: 'ws-1',
      owner: { kind: 'agent', id: 'agent-1' },
      hostAgentId: null,
      ownerName: 'Agent',
      scope: 'full',
      caseId: null,
      trials: over.trials ?? 1,
      agentVersion: 1,
      skillVersion: null,
      config: {
        provider: 'openrouter',
        model: 'model-x',
        strategy: 'single-pass',
        systemPrompt: over.systemPrompt ?? 'You are the original reviewer.',
      },
      datasetVersion: 3,
      casesSnapshot: cases,
      caseTrialsTotal: cases.length * (over.trials ?? 1),
    });

  const execute = (run: RunRecord, llm: LLMProvider, skillBlocks: string[] = []) =>
    executor.execute(run, { llm, skillBlocks, isCancelled: () => cancelled });

  beforeEach(() => {
    repo = new MemoryEvalRepo();
    logs = [];
    cancelled = false;
    const deps: EvalDeps = {
      evalRepo: repo,
      git: {
        async diff() {
          throw new Error('git is not used by a run');
        },
      },
      async llm() {
        throw new Error('llm provider is handed in by the run service');
      },
    };
    executor = new EvalRunExecutor(deps, log);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('AC-29 / AC-80: a run works on its snapshot, not on later edits of cases or of the agent', async () => {
    const held = gate();
    const llm = new FakeLlm(async () => {
      await held.promise;
      return review([finding(11, 11)]);
    });
    const run = await startRun([snapshotCase('c1')]);
    // The "live" data that changes after the start: none of it may reach the run.
    repo.cases.set('c1', {
      id: 'c1',
      inputDiff: OTHER_DIFF,
      expectations: [mustFind('new-e', 500, 501)],
    } as never);
    repo.agents.set('agent-1', { systemPrompt: 'EDITED PROMPT' } as never);

    const done = execute(run, llm);
    repo.cases.get('c1')!.inputDiff = 'changed again';
    held.release();
    await done;

    const text = llm.requests[0]!.messages.map((m) => m.content).join('\n');
    expect(text).toContain('sk_live_TEST');
    expect(text).not.toContain('another_value');
    expect(text).toContain('You are the original reviewer.');
    expect(text).not.toContain('EDITED PROMPT');
    const [stored] = repo.results;
    expect(stored!.status).toBe('passed');
    expect(stored!.foundExpectationIds).toEqual(['c1-e1']);
  });

  it('AC-30: the request holds diff, prompt, one skill block, title and description and no other context', async () => {
    const llm = new FakeLlm(async () => review([]));
    const run = await startRun([snapshotCase('c1', { expectations: [] })]);
    await execute(run, llm, ['### Skill: Rubric (rubric, v2)\nbe strict']);

    const req = llm.requests[0]!;
    const text = req.messages.map((m) => m.content).join('\n');
    expect(req.model).toBe('model-x');
    expect(text).toContain('You are the original reviewer.');
    expect(text).toContain('sk_live_TEST');
    expect(text).toContain('### Skill: Rubric (rubric, v2)');
    expect(text).toContain('Add config');
    expect(text).toContain('Adds the config file');
    expect(req.sessionId).toBe(`eval:${run.id}`);
    for (const header of [
      '## PR intent',
      '## Relevant memory',
      '## Repo skeleton',
      '## Project context',
      '## Callers of changed symbols',
    ]) {
      expect(text).not.toContain(header);
    }
    expect(req.maxRetries).toBe(2);
  });

  it('AC-30: without skills and without a description those sections are absent', async () => {
    const llm = new FakeLlm(async () => review([]));
    const run = await startRun([snapshotCase('c1', { pr_meta: { title: 'T', description: null } })]);
    await execute(run, llm);
    const text = llm.requests[0]!.messages.map((m) => m.content).join('\n');
    expect(text).not.toContain('## Skills / rules');
    expect(text).not.toContain('## PR description');
  });

  it('AC-37: a case that throws is an error trial, the others are scored and the run is done', async () => {
    const llm = new FakeLlm(async (_req, i) => {
      if (i === 1) throw new Error('provider exploded');
      return review([finding(11, 11)]);
    });
    const run = await startRun([snapshotCase('c1'), snapshotCase('c2'), snapshotCase('c3')]);
    await execute(run, llm);

    expect(repo.results.map((r) => [r.caseId, r.status])).toEqual([
      ['c1', 'passed'],
      ['c2', 'error'],
      ['c3', 'passed'],
    ]);
    expect(repo.results[1]!.error).toBe('provider exploded');
    expect(repo.results[1]!.costUsd).toBeNull();
    const finished = repo.runs.get(run.id)!;
    expect(finished.status).toBe('done');
    expect(finished.casesError).toBe(1);
    expect(finished.casesPassed).toBe(2);
    expect(finished.costUsd).toBeNull();
    expect(llm.requests).toHaveLength(3);
  });

  it('AC-37: a never-answering case times out after 180 s and the next case still runs', async () => {
    vi.useFakeTimers();
    const llm = new FakeLlm((_req, i) => (i === 1 ? new Promise<Review>(() => {}) : Promise.resolve(review([finding(11, 11)]))));
    const run = await startRun([snapshotCase('c1'), snapshotCase('c2'), snapshotCase('c3')]);
    const done = execute(run, llm);

    await vi.advanceTimersByTimeAsync(TRIAL_DEADLINE_MS - 1000);
    expect(repo.results.map((r) => r.status)).toEqual(['passed']);
    await vi.advanceTimersByTimeAsync(1000);
    await done;

    expect(repo.results.map((r) => [r.caseId, r.status, r.error])).toEqual([
      ['c1', 'passed', null],
      ['c2', 'error', 'timeout'],
      ['c3', 'passed', null],
    ]);
    expect(repo.runs.get(run.id)!.status).toBe('done');
    expect(logs.some((l) => l.level === 'warn' && (l.obj as { code: string }).code === 'timeout')).toBe(true);
  });

  it('AC-38: every trial in error -> the run is failed with the first error', async () => {
    const llm = new FakeLlm(async (_req, i) => {
      throw new Error(`boom ${i}`);
    });
    const run = await startRun([snapshotCase('c1'), snapshotCase('c2')]);
    await execute(run, llm);
    const finished = repo.runs.get(run.id)!;
    expect(finished.status).toBe('failed');
    expect(finished.error).toBe('boom 0');
    expect(finished.casesError).toBe(2);
  });

  it('AC-40: case_trials_completed grows by one per finished trial', async () => {
    const held = gate();
    const llm = new FakeLlm(async (_req, i) => {
      if (i === 1) await held.promise;
      return review([]);
    });
    const run = await startRun([snapshotCase('c1', { expectations: [] }), snapshotCase('c2', { expectations: [] })]);
    expect(repo.runs.get(run.id)!.caseTrialsCompleted).toBe(0);
    const done = execute(run, llm);
    await vi.waitFor(() => expect(repo.runs.get(run.id)!.caseTrialsCompleted).toBe(1));
    held.release();
    await done;
    expect(repo.runs.get(run.id)!.caseTrialsCompleted).toBe(2);
    expect(repo.runs.get(run.id)!.caseTrialsTotal).toBe(2);
  });

  it('AC-57: a stored result holds findings, matches, dropped citations, counts, duration and cost', async () => {
    const llm = new FakeLlm(async () =>
      review([finding(11, 11), { ...finding(99, 99, 'Bad citation') }, finding(13, 13, 'Elsewhere')]),
    );
    const run = await startRun([
      snapshotCase('c1', { expectations: [mustFind('e1', 11, 11), { ...mustFind('e2', 14, 14), kind: 'must_not_flag' }] }),
    ]);
    await execute(run, llm);

    const r = repo.results[0]!;
    expect(r).toMatchObject({
      runId: run.id,
      caseId: 'c1',
      caseRevision: 1,
      trial: 1,
      status: 'passed',
      foundExpectationIds: ['e1'],
      returned: 3,
      mustFindTotal: 1,
      mustFindFound: 1,
      tp: 1,
      violations: 0,
      unlabelled: 1,
      costUsd: 0.01,
    });
    expect(r.grounded.map((g) => [g.title, g.matched_expectation_ids])).toEqual([
      ['Hardcoded key', ['e1']],
      ['Elsewhere', []],
    ]);
    expect(r.dropped).toHaveLength(1);
    expect(r.dropped[0]).toMatchObject({ title: 'Bad citation', file: 'src/a.ts' });
    expect(r.dropped[0]!.reason).toMatch(/do not intersect/);
    expect(typeof r.durationMs).toBe('number');
    const finished = repo.runs.get(run.id)!;
    expect(finished).toMatchObject({ status: 'done', invalidCitations: 1, casesTotal: 1, casesPassed: 1 });
    expect(finished.recall).toBe(1);
    expect(finished.precision).toBe(1);
    expect(finished.groundingPassRate).toBeCloseTo(2 / 3);
  });

  it('AC-85: cancelling while case 2 waits keeps case 1 scored and writes nothing for 2-4', async () => {
    vi.useFakeTimers();
    const llm = new FakeLlm((_req, i) => (i === 1 ? new Promise<Review>(() => {}) : Promise.resolve(review([]))));
    const run = await startRun([1, 2, 3, 4].map((n) => snapshotCase(`c${n}`, { expectations: [] })));
    const done = execute(run, llm);

    await vi.advanceTimersByTimeAsync(100);
    expect(repo.results).toHaveLength(1);
    cancelled = true;
    await vi.advanceTimersByTimeAsync(1000);
    await done;

    expect(repo.results.map((r) => r.caseId)).toEqual(['c1']);
    expect(llm.requests).toHaveLength(2);
    expect(repo.writes).not.toContain('finishRun');
  });

  it('AC-85: an answer that arrives after the cancel is not written', async () => {
    const held = gate();
    const llm = new FakeLlm(async () => {
      await held.promise;
      return review([]);
    });
    const run = await startRun([snapshotCase('c1', { expectations: [] })]);
    const done = execute(run, llm);
    cancelled = true;
    held.release();
    await done;
    expect(repo.results).toHaveLength(0);
  });

  it('NFR-1: 3 cases x 2 trials in single-pass make exactly 6 model calls, and nothing else is called', async () => {
    const llm = new FakeLlm(async () => review([]));
    const run = await startRun([1, 2, 3].map((n) => snapshotCase(`c${n}`, { expectations: [] })), { trials: 2 });
    await execute(run, llm);
    expect(llm.requests).toHaveLength(6);
    expect(llm.other).toBe(0);
    expect(repo.results.map((r) => `${r.caseId}/${r.trial}`)).toEqual([
      'c1/1', 'c1/2', 'c2/1', 'c2/2', 'c3/1', 'c3/2',
    ]);
  });

  it('NFR-5 / NFR-7: only the two log kinds, and no log line carries case content', async () => {
    const llm = new FakeLlm(async (_req, i) => {
      if (i === 0) throw new Error('echoed sk_live_TEST in a provider message');
      return review([finding(11, 11)]);
    });
    const run = await startRun([snapshotCase('c1'), snapshotCase('c2')]);
    await execute(run, llm);

    expect(new Set(logs.map((l) => l.msg))).toEqual(new Set(['eval: case trial error', 'eval: run finished']));
    expect(logs.find((l) => l.msg === 'eval: case trial error')!.obj).toEqual({
      runId: run.id,
      caseId: 'c1',
      code: 'Error',
    });
    expect(Object.keys(logs.find((l) => l.msg === 'eval: run finished')!.obj as object).sort()).toEqual(
      ['completed', 'durationMs', 'ownerId', 'ownerKind', 'runId', 'status', 'total'],
    );
    expect(JSON.stringify(logs)).not.toContain('sk_live_TEST');
    expect(JSON.stringify(logs)).not.toContain('Adds the config file');
  });

  it('AC-31: a run creates no agent_runs, reviews or findings (the executor holds only the eval repo)', async () => {
    const llm = new FakeLlm(async () => review([finding(11, 11)]));
    const run = await startRun([snapshotCase('c1')]);
    await execute(run, llm);
    expect(new Set(repo.writes)).toEqual(new Set(['insertRun', 'recordTrialResult', 'finishRun']));
  });
});
