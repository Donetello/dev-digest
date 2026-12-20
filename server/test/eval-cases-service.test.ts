import { describe, it, expect, beforeEach } from 'vitest';
import type { UnifiedDiff } from '@devdigest/shared';
import { EvalCasesService } from '../src/modules/eval/service.js';
import { parseUnifiedDiff } from '../src/platform/diff-parser.js';
import { AppError } from '../src/platform/errors.js';
import type { EvalDeps, FindingForDraft } from '../src/modules/eval/ports.js';
import type { TrialResultRecord } from '../src/modules/eval/domain/types.js';
import { MemoryEvalRepo } from './helpers/eval-memory-repo.js';

const AGENT = '11111111-1111-4111-8111-111111111111';
const FINDING = '22222222-2222-4222-8222-222222222222';
const PR = '33333333-3333-4333-8333-333333333333';
const WS = 'ws-1';

const RAW = `diff --git a/src/a.ts b/src/a.ts
--- a/src/a.ts
+++ b/src/a.ts
@@ -10,3 +10,4 @@
 context line
+const key = "sk_live_TEST";
 more context
 tail
`;

const finding = (over: Partial<FindingForDraft> = {}): FindingForDraft => ({
  id: FINDING,
  file: 'src/a.ts',
  startLine: 11,
  endLine: 11,
  severity: 'CRITICAL',
  category: 'security',
  title: 'Hardcoded key',
  accepted: true,
  dismissed: false,
  reviewAgentId: AGENT,
  pr: { id: PR, number: 7, title: 'Add config', body: 'desc', base: 'main', headSha: 'abc' },
  repo: { owner: 'acme', name: 'api' },
  ...over,
});

const noLog = { info() {}, warn() {}, error() {} };
const mustFind = (start = 11, end = 11) => ({
  kind: 'must_find' as const,
  file: 'src/a.ts',
  start_line: start,
  end_line: end,
});
const body = (name: string, expectations = [mustFind()]) => ({
  name,
  inputDiff: RAW,
  prMeta: { title: 'T', description: null },
  expectations,
});

async function code(p: Promise<unknown>): Promise<{ code: string; status: number; details?: unknown }> {
  try {
    await p;
  } catch (e) {
    const err = e as AppError;
    return { code: err.code, status: err.statusCode, details: err.details };
  }
  throw new Error('expected a rejection');
}

describe('EvalCasesService', () => {
  let repo: MemoryEvalRepo;
  let gitDiff: UnifiedDiff | Error;
  let gitCalls: number;
  let service: EvalCasesService;
  const owner = { kind: 'agent' as const, id: AGENT };

  beforeEach(() => {
    repo = new MemoryEvalRepo();
    repo.agents.set(AGENT, {
      id: AGENT,
      name: 'Security Reviewer',
      enabled: true,
      version: 1,
      provider: 'openai',
      model: 'm',
      strategy: 'single-pass',
      systemPrompt: 'p',
    });
    repo.findings.set(FINDING, finding());
    gitDiff = parseUnifiedDiff(RAW);
    gitCalls = 0;
    const deps: EvalDeps = {
      evalRepo: repo,
      git: {
        async diff() {
          gitCalls++;
          if (gitDiff instanceof Error) throw gitDiff;
          return gitDiff;
        },
      },
      async llm() {
        throw new Error('no llm in case tests');
      },
    };
    service = new EvalCasesService(deps, noLog);
  });

  describe('draft', () => {
    it('AC-6: carries every field and the agent\'s existing case of the same PR', async () => {
      const existing = await service.create(WS, owner, { ...body('earlier'), sourceFindingId: FINDING });
      const d = await service.draft(WS, FINDING);
      expect(d).toMatchObject({
        findingId: FINDING,
        agent: { id: AGENT, name: 'Security Reviewer' },
        repo: 'acme/api',
        prNumber: 7,
        prTitle: 'Add config',
        prDescription: 'desc',
        inputDiff: RAW,
        expectation: {
          kind: 'must_find',
          file: 'src/a.ts',
          start_line: 11,
          end_line: 11,
          severity: 'CRITICAL',
          category: 'security',
          title: 'Hardcoded key',
          source_finding_id: FINDING,
        },
      });
      expect(d.existingCases.map((v) => v.case.id)).toEqual([existing.case.id]);
    });

    it('AC-7: without a live diff the stored patches are used', async () => {
      gitDiff = new Error('no clone');
      repo.patches.set(PR, [{ path: 'src/a.ts', patch: '@@ -10,3 +10,4 @@\n context line\n+x\n more\n tail' }]);
      const d = await service.draft(WS, FINDING);
      expect(gitCalls).toBe(1);
      expect(parseUnifiedDiff(d.inputDiff).files.map((f) => f.path)).toEqual(['src/a.ts']);
    });

    it('AC-7: no live diff and no patches -> 422 no_diff', async () => {
      gitDiff = { raw: '', files: [] };
      expect(await code(service.draft(WS, FINDING))).toMatchObject({ code: 'no_diff', status: 422 });
    });

    it('AC-8: an undecided finding -> 409 finding_not_decided', async () => {
      repo.findings.set(FINDING, finding({ accepted: false, dismissed: false }));
      expect(await code(service.draft(WS, FINDING))).toMatchObject({ code: 'finding_not_decided', status: 409 });
    });

    it('AC-9: the review\'s agent is gone -> 409 agent_missing', async () => {
      repo.agents.clear();
      expect(await code(service.draft(WS, FINDING))).toMatchObject({ code: 'agent_missing', status: 409 });
    });

    it('unknown finding or another workspace -> 404', async () => {
      expect((await code(service.draft(WS, '44444444-4444-4444-8444-444444444444'))).status).toBe(404);
      expect((await code(service.draft('other-ws', FINDING))).status).toBe(404);
    });

    it('AC-13: a dismissed finding becomes a must_not_flag', async () => {
      repo.findings.set(FINDING, finding({ accepted: false, dismissed: true }));
      expect((await service.draft(WS, FINDING)).expectation.kind).toBe('must_not_flag');
    });

    it('AC-10: stores nothing', async () => {
      await service.draft(WS, FINDING);
      expect(repo.writes).toEqual([]);
      expect(repo.cases.size).toBe(0);
    });
  });

  describe('create, update, append, delete', () => {
    it('AC-16: a hand-written case is manual, owned by the agent, ids assigned', async () => {
      const v = await service.create(WS, owner, body('manual one'));
      expect(v.case.source).toEqual({ kind: 'manual', findingId: null, repo: null, prNumber: null });
      expect(v.case.owner).toEqual(owner);
      expect(v.case.expectations[0]!.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(v.sourceAvailable).toBe(true);
    });

    it('a case saved from a finding stores repo and PR number; an undecided one is refused', async () => {
      const v = await service.create(WS, owner, { ...body('from finding'), sourceFindingId: FINDING });
      expect(v.case.source).toEqual({ kind: 'finding', findingId: FINDING, repo: 'acme/api', prNumber: 7 });
      repo.findings.set(FINDING, finding({ accepted: false }));
      expect(await code(service.create(WS, owner, { ...body('x2'), sourceFindingId: FINDING }))).toMatchObject({
        code: 'finding_not_decided',
      });
    });

    it('AC-17: text that is no diff -> 422 invalid_diff', async () => {
      const r = await code(service.create(WS, owner, { ...body('bad'), inputDiff: 'hello' }));
      expect(r).toMatchObject({ code: 'invalid_diff', status: 422 });
    });

    it('AC-18: an expectation outside the hunks -> 422 with its index', async () => {
      const r = await code(service.create(WS, owner, body('far', [mustFind(11, 11), mustFind(900, 910)])));
      expect(r).toMatchObject({ code: 'expectation_out_of_diff', status: 422, details: { index: 1 } });
      expect(repo.cases.size).toBe(0);
    });

    it('AC-19: overlapping must_find and must_not_flag -> 422 conflicting_expectations', async () => {
      const r = await code(
        service.create(WS, owner, body('conflict', [mustFind(10, 12), { ...mustFind(12, 13), kind: 'must_not_flag' as never }])),
      );
      expect(r).toMatchObject({ code: 'conflicting_expectations', status: 422 });
    });

    it('AC-20: a name taken by another case of the owner (any letter case) -> 409 name_taken', async () => {
      await service.create(WS, owner, body('stripe-key-leak'));
      expect(await code(service.create(WS, owner, body('Stripe-Key-Leak')))).toMatchObject({
        code: 'name_taken',
        status: 409,
      });
    });

    it('AC-22: the dataset version grows by 3 over create, edit, delete and stays on an unchanged save', async () => {
      const created = await service.create(WS, owner, body('one'));
      expect(await repo.datasetVersion(owner)).toBe(1);
      const same = await service.update(WS, created.case.id, {
        ...body('one'),
        expectations: created.case.expectations,
      });
      expect(await repo.datasetVersion(owner)).toBe(1);
      expect(same.case.revision).toBe(1);
      const edited = await service.update(WS, created.case.id, { ...body('one renamed'), expectations: created.case.expectations });
      expect(edited.case.revision).toBe(2);
      expect(await repo.datasetVersion(owner)).toBe(2);
      await service.remove(WS, created.case.id);
      expect(await repo.datasetVersion(owner)).toBe(3);
      expect((await service.list(WS, owner)).datasetVersion).toBe(3);
    });

    it('the service pairs every case write with one dataset-version bump of the owner', async () => {
      const created = await service.create(WS, owner, body('paired'));
      expect(repo.writes).toEqual(['createCase', 'bumpDatasetVersion']);
      repo.writes.length = 0;
      await service.update(WS, created.case.id, { ...body('paired 2'), expectations: created.case.expectations });
      expect(repo.writes).toEqual(['updateCase', 'bumpDatasetVersion']);
      repo.writes.length = 0;
      await service.appendExpectation(WS, created.case.id, mustFind(12, 12));
      expect(repo.writes).toEqual(['updateCase', 'bumpDatasetVersion']);
      repo.writes.length = 0;
      await service.remove(WS, created.case.id);
      expect(repo.writes).toEqual(['deleteCase', 'bumpDatasetVersion']);
      expect(await repo.datasetVersion(owner)).toBe(4);
    });

    it('no bump when the case is missing (delete) or vanished before the write (update)', async () => {
      expect((await code(service.remove(WS, FINDING))).status).toBe(404);
      const created = await service.create(WS, owner, body('vanishing'));
      repo.writes.length = 0;
      const realUpdate = repo.updateCase.bind(repo);
      repo.updateCase = async (ws, id, patch) => {
        repo.cases.delete(id);
        return realUpdate(ws, id, patch);
      };
      expect(
        (await code(service.update(WS, created.case.id, { ...body('vanishing 2'), expectations: created.case.expectations }))).status,
      ).toBe(404);
      expect(repo.writes).toEqual(['updateCase']);
      expect(await repo.datasetVersion(owner)).toBe(1);
    });

    it('a name clash on write bumps nothing', async () => {
      await service.create(WS, owner, body('first'));
      const second = await service.create(WS, owner, body('second'));
      repo.writes.length = 0;
      // Slip past the service's own pre-check so the repository raises NameTakenError.
      const realList = repo.listCases.bind(repo);
      repo.listCases = async () => [];
      const r = await code(service.update(WS, second.case.id, { ...body('FIRST'), expectations: second.case.expectations }));
      repo.listCases = realList;
      expect(r).toMatchObject({ code: 'name_taken', status: 409 });
      expect(repo.writes).toEqual(['updateCase']);
      expect(await repo.datasetVersion(owner)).toBe(2);
    });

    it('AC-12: append keeps the diff, validates against it, refuses a repeated finding', async () => {
      const created = await service.create(WS, owner, body('base'));
      const withExp = await service.appendExpectation(WS, created.case.id, {
        ...mustFind(12, 12),
        source_finding_id: FINDING,
      });
      expect(withExp.case.expectations).toHaveLength(2);
      expect(withExp.case.inputDiff).toBe(RAW);
      expect(withExp.case.revision).toBe(2);
      expect(
        await code(service.appendExpectation(WS, created.case.id, { ...mustFind(12, 12), source_finding_id: FINDING })),
      ).toMatchObject({ code: 'duplicate_expectation', status: 409 });
      expect(
        await code(service.appendExpectation(WS, created.case.id, mustFind(500, 501))),
      ).toMatchObject({ code: 'expectation_out_of_diff' });
    });

    it('unknown owner or case -> 404', async () => {
      expect((await code(service.create(WS, { kind: 'skill', id: AGENT }, body('x')))).status).toBe(404);
      expect((await code(service.get(WS, FINDING))).status).toBe(404);
      expect((await code(service.remove(WS, FINDING))).status).toBe(404);
    });
  });

  describe('last_result', () => {
    const result = (caseId: string, revision: number, over: Partial<TrialResultRecord> = {}): TrialResultRecord => ({
      runId: 'run-1',
      caseId,
      caseRevision: revision,
      trial: 1,
      status: 'passed',
      error: null,
      grounded: [],
      dropped: [],
      foundExpectationIds: [],
      returned: 0,
      mustFindTotal: 1,
      mustFindFound: 1,
      tp: 1,
      violations: 0,
      unlabelled: 0,
      durationMs: 1800,
      costUsd: 0.02,
      finishedAt: new Date('2026-01-01T00:00:00Z'),
      ...over,
    });

    it('never_run without a result; the result of the current revision; stale after an edit', async () => {
      const c = await service.create(WS, owner, body('lr'));
      expect((await service.get(WS, c.case.id)).lastResult).toMatchObject({ status: 'never_run', expected: 1, got: 0 });

      repo.runs.set('run-1', { status: 'done' } as never);
      repo.results.push(result(c.case.id, 1));
      expect((await service.get(WS, c.case.id)).lastResult).toMatchObject({
        status: 'passed',
        expected: 1,
        durationMs: 1800,
        costUsd: 0.02,
      });

      await service.update(WS, c.case.id, { ...body('lr'), prMeta: { title: 'changed', description: null }, expectations: c.case.expectations });
      expect((await service.get(WS, c.case.id)).lastResult.status).toBe('stale');
    });
  });
});
