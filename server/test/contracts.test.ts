import { describe, it, expect } from 'vitest';
import {
  Review,
  Finding,
  Intent,
  BlastRadius,
  Risks,
  PrHistory,
  SmartDiff,
  SmartDiffRole,
  Conformance,
  OnboardingTour,
  OnboardingTourState,
  OnboardingTourStarted,
  EvalCase,
  EvalRunComparison,
  EvalRunStart,
  MemoryItem,
  RunTrace,
  Settings,
  Repo,
  PrDetail,
} from '@devdigest/shared';

/**
 * Contract tests — parse/round-trip the fixtures from data.jsx/data2.jsx
 * so feature agents can rely on the schemas matching the prototype data.
 */
describe('AI contracts parse fixtures', () => {
  it('Review + Finding (data.jsx VERDICT/FINDINGS)', () => {
    const review = Review.parse({
      verdict: 'request_changes',
      summary: 'Two blockers before merge.',
      score: 61,
      findings: [
        {
          id: 'f1',
          severity: 'CRITICAL',
          category: 'security',
          title: 'Hardcoded Stripe secret key in commit',
          file: 'src/config.ts',
          start_line: 12,
          end_line: 12,
          rationale: 'Line 12 contains a literal `sk_live_` Stripe key.',
          suggestion: 'Move to env and rotate.',
          confidence: 0.98,
          kind: 'secret_leak',
        },
      ],
    });
    expect(review.findings).toHaveLength(1);
    expect(review.score).toBe(61);
  });

  it('lethal-trifecta Finding variant', () => {
    const f = Finding.parse({
      id: 'f2',
      severity: 'CRITICAL',
      category: 'security',
      title: 'Lethal trifecta',
      file: 'src/api/public/webhooks.ts',
      start_line: 61,
      end_line: 74,
      rationale: 'all three legs present',
      confidence: 0.79,
      kind: 'lethal_trifecta',
      trifecta_components: ['private_data_access', 'untrusted_input', 'exfil_path'],
      evidence: [{ component: 'untrusted_input', file: 'src/api/public/webhooks.ts', line: 61 }],
    });
    expect(f.trifecta_components).toContain('exfil_path');
  });

  it('Intent / BlastRadius / Risks / PrHistory', () => {
    expect(() =>
      Intent.parse({ intent: 'x', in_scope: ['a'], out_of_scope: ['b'] }),
    ).not.toThrow();
    expect(() =>
      BlastRadius.parse({
        changed_symbols: [{ name: 'rateLimit', file: 'a.ts', kind: 'function' }],
        downstream: [
          {
            symbol: 'rateLimit',
            callers: [{ name: 'publicRouter', file: 'b.ts', line: 23 }],
            endpoints_affected: ['GET /x'],
            crons_affected: ['c'],
          },
        ],
        summary: 's',
      }),
    ).not.toThrow();
    expect(() =>
      Risks.parse({
        risks: [{ kind: 'security', title: 't', explanation: 'e', severity: 'high', file_refs: [] }],
      }),
    ).not.toThrow();
    expect(() =>
      PrHistory.parse({
        history: [
          {
            pr_number: 401,
            title: 't',
            merged_at: '2026-03-18',
            author: 'a',
            files_overlap: [],
            notes: 'n',
          },
        ],
      }),
    ).not.toThrow();
  });

  it('SmartDiff (data.jsx DIFF)', () => {
    const d = SmartDiff.parse({
      groups: [
        {
          role: 'core',
          files: [{ path: 'a.ts', additions: 84, deletions: 0, finding_lines: [28, 52] }],
        },
      ],
      split_suggestion: { too_big: false, total_lines: 285, proposed_splits: [] },
    });
    expect(d.groups[0]!.role).toBe('core');
  });

  it('SmartDiffRole: five roles in display order', () => {
    expect(SmartDiffRole.options).toEqual(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
    const d = SmartDiff.parse({
      groups: [
        { role: 'tests', files: [{ path: 'a.test.ts', additions: 1, deletions: 0, finding_lines: [] }] },
        { role: 'docs', files: [{ path: 'README.md', additions: 2, deletions: 1, finding_lines: [] }] },
      ],
      split_suggestion: { too_big: false, total_lines: 4, proposed_splits: [] },
    });
    expect(d.groups.map((g) => g.role)).toEqual(['tests', 'docs']);
    expect(() => SmartDiffRole.parse('vendor')).toThrow();
  });

  describe('OnboardingTour', () => {
    const base = {
      kind: 'full',
      skeleton_reason: null,
      basis: 'import_graph',
      main_language: 'TypeScript',
      commit: 'abc123',
      generated_at: '2026-12-14T10:00:00.000Z',
      files_indexed: 10,
      files_total: 12,
      tree_files: 20,
      architecture: {
        overview: 'Overview',
        stack: ['TypeScript'],
        nodes: [{ id: 'a', label: 'A', kind: 'area' }],
        edges: [{ from: 'a', to: 'a' }],
        linked_paths: ['src/a.ts'],
      },
      critical_paths: [{ path: 'src/a.ts', why: 'core' }],
      reading_path: [{ path: 'README.md', why: 'start' }],
      run_steps: [{ command: 'pnpm dev', comment: null }],
      readme_path: 'README.md',
      first_tasks: [{ title: 'Fix', path: 'src/a.ts', line: 3, complexity: 'low' }],
    };

    it('parses a full tour', () => {
      expect(OnboardingTour.parse(base).kind).toBe('full');
    });

    it('parses a skeleton', () => {
      const skeleton = {
        ...base,
        kind: 'skeleton',
        skeleton_reason: 'no_index',
        basis: 'none',
        main_language: null,
        architecture: { overview: null, stack: [], nodes: [], edges: [], linked_paths: [] },
        first_tasks: [{ title: 'Add README.md', path: 'README.md', line: null, complexity: null }],
      };
      expect(OnboardingTour.parse(skeleton).skeleton_reason).toBe('no_index');
    });

    it('parses the state with tour: null and the started answer', () => {
      const state = OnboardingTourState.parse({
        repo_state: 'ready',
        generating: false,
        outdated: false,
        last_failure: null,
        last_generation: null,
        tour: null,
      });
      expect(state.tour).toBeNull();
      expect(OnboardingTourStarted.parse({ status: 'generating' }).status).toBe('generating');
    });

    it('refuses an unknown kind, basis or complexity', () => {
      expect(() => OnboardingTour.parse({ ...base, kind: 'partial' })).toThrow();
      expect(() => OnboardingTour.parse({ ...base, basis: 'guess' })).toThrow();
      expect(() =>
        OnboardingTour.parse({
          ...base,
          first_tasks: [{ title: 'Fix', path: 'a', line: null, complexity: 'high' }],
        }),
      ).toThrow();
    });
  });

  it('Conformance / MemoryItem', () => {
    expect(() =>
      Conformance.parse({
        spec_id: 's1',
        spec_title: 'Spec',
        items: [{ requirement: 'r', status: 'implemented' }],
        completeness_pct: 80,
      }),
    ).not.toThrow();
    expect(() =>
      MemoryItem.parse({
        content: 'c',
        scope: 'team',
        kind: 'decision',
        confidence: 0.92,
        sources: [{ pr: 401, context: 'ctx' }],
      }),
    ).not.toThrow();
  });

  describe('eval contracts', () => {
    const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    const expectation = (n: number, over: Record<string, unknown> = {}) => ({
      id: uuid(100 + n),
      kind: 'must_find',
      file: 'src/a.ts',
      start_line: 3,
      end_line: 5,
      ...over,
    });
    const evalCase = (over: Record<string, unknown> = {}) => ({
      id: uuid(1),
      owner_kind: 'agent',
      owner_id: uuid(2),
      name: 'sql injection in query builder',
      input_diff: 'diff --git a/src/a.ts b/src/a.ts\n',
      pr_meta: { title: 'Add query', description: null },
      expectations: [expectation(1)],
      source: { kind: 'manual', available: true },
      last_result: {
        status: 'never_run',
        expected: 1,
        got: 0,
        ran_at: null,
        duration_ms: null,
        cost_usd: null,
        error: null,
      },
      created_at: '2026-12-19T10:00:00Z',
      updated_at: '2026-12-19T10:00:00Z',
      ...over,
    });
    const run = (over: Record<string, unknown> = {}) => ({
      id: uuid(10),
      owner_kind: 'agent',
      owner_id: uuid(2),
      owner_name: 'Security Reviewer',
      scope: 'full',
      case_id: null,
      status: 'done',
      error: null,
      started_at: '2026-12-19T10:00:00Z',
      finished_at: '2026-12-19T10:05:00Z',
      trials: 1,
      agent_version: 7,
      provider: 'openrouter',
      model: 'deepseek/deepseek-chat',
      strategy: 'auto',
      dataset_version: 3,
      case_trials_total: 4,
      case_trials_completed: 4,
      recall: 0.75,
      precision: 1,
      grounding_pass_rate: 0.9,
      invalid_citations: 0,
      unlabelled: 1,
      cases_total: 4,
      cases_passed: 3,
      cases_error: 0,
      cost_usd: null,
      duration_ms: 300000,
      ...over,
    });

    it('a valid EvalCase parses', () => {
      expect(() => EvalCase.parse(evalCase())).not.toThrow();
    });

    it('rejects a name of 81 characters', () => {
      expect(() => EvalCase.parse(evalCase({ name: 'x'.repeat(81) }))).toThrow();
      expect(() => EvalCase.parse(evalCase({ name: 'x'.repeat(80) }))).not.toThrow();
    });

    it('rejects 51 expectations', () => {
      const many = (n: number) => Array.from({ length: n }, (_, i) => expectation(i));
      expect(() => EvalCase.parse(evalCase({ expectations: many(51) }))).toThrow();
      expect(() => EvalCase.parse(evalCase({ expectations: many(50) }))).not.toThrow();
    });

    it('rejects end_line < start_line', () => {
      expect(() =>
        EvalCase.parse(
          evalCase({ expectations: [expectation(1, { start_line: 5, end_line: 4 })] }),
        ),
      ).toThrow();
    });

    it('EvalRunStart accepts trials 1-3 and rejects 4', () => {
      expect(() => EvalRunStart.parse({ trials: 3 })).not.toThrow();
      expect(() => EvalRunStart.parse({})).not.toThrow();
      expect(() => EvalRunStart.parse({ trials: 4 })).toThrow();
    });

    it('EvalRunComparison parses two runs', () => {
      const metrics = {
        recall: 0.5,
        precision: null,
        grounding_pass_rate: 1,
        invalid_citations: 0,
        cases_passed: 2,
      };
      expect(() =>
        EvalRunComparison.parse({
          older: run({ id: uuid(11), system_prompt: 'a' }),
          newer: run({ id: uuid(12), system_prompt: 'b' }),
          dataset_differs: false,
          shared: { cases: 3, older: metrics, newer: metrics },
          changed_cases: [{ case_id: uuid(1), name: 'c', older: 'passed', newer: 'failed' }],
        }),
      ).not.toThrow();
    });
  });

  it('RunTrace (data2.jsx TRACE single-document)', () => {
    const trace = RunTrace.parse({
      config: { agent: 'Security Reviewer', version: 'v7', model: 'gpt-4.1', pr: 482, source: 'local' },
      stats: { duration_ms: 8200, tokens_in: 14820, tokens_out: 1240, findings: 3, grounding: '3/3 passed' },
      prompt_assembly: { system: 's', user: 'u' },
      tool_calls: [{ tool: 'read_file', args: "'src/config.ts'", meta: '1,240 bytes', ms: 120 }],
      raw_output: '{}',
      memory_pulled: [{ pr: 288, text: 'verified via stripe-signature' }],
      specs_read: ['specs/security-baseline.md'],
      log: [{ t: '00.00', kind: 'info', msg: 'started' }],
    });
    expect(trace.tool_calls).toHaveLength(1);
  });
});

describe('platform DTOs', () => {
  it('Settings defaults + passthrough', () => {
    const s = Settings.parse({ extra_key: 'x' });
    expect(s.theme).toBe('dark');
    expect((s as Record<string, unknown>).extra_key).toBe('x');
  });

  it('Repo + PrDetail', () => {
    expect(() =>
      Repo.parse({
        id: 'r1',
        workspace_id: 'w1',
        owner: 'acme',
        name: 'payments-api',
        full_name: 'acme/payments-api',
        default_branch: 'main',
        clone_path: null,
        last_polled_at: null,
        created_by: null,
      }),
    ).not.toThrow();
    expect(() =>
      PrDetail.parse({
        number: 482,
        title: 't',
        author: 'a',
        branch: 'b',
        base: 'main',
        head_sha: 'sha',
        additions: 1,
        deletions: 0,
        files_count: 1,
        status: 'open',
        files: [],
        commits: [],
      }),
    ).not.toThrow();
  });
});

describe('skills contracts', () => {
  const skill = {
    id: 's1',
    name: 'pr-quality-rubric',
    description: 'Rubric',
    type: 'rubric',
    source: 'manual',
    body: '# Rubric',
    enabled: true,
    needs_vetting: false,
    version: 5,
  };

  it('SkillSource accepts imported_file', async () => {
    const { SkillSource } = await import('@devdigest/shared');
    expect(() => SkillSource.parse('imported_file')).not.toThrow();
  });

  it('Skill requires needs_vetting', async () => {
    const { Skill } = await import('@devdigest/shared');
    expect(() => Skill.parse(skill)).not.toThrow();
    const { needs_vetting: _omit, ...without } = skill;
    expect(() => Skill.parse(without)).toThrow();
  });

  it('CreateSkillRequest accepts imported and extracted sources only', async () => {
    const { CreateSkillRequest } = await import('@devdigest/shared');
    const base = { name: 'n', description: 'd', type: 'rubric', body: 'b' };
    expect(CreateSkillRequest.parse({ ...base, source: 'community' }).source).toBe('community');
    expect(CreateSkillRequest.parse(base).source).toBeUndefined();
    expect(CreateSkillRequest.parse({ ...base, source: 'extracted' }).source).toBe('extracted');
    expect(() => CreateSkillRequest.parse({ ...base, source: 'manual' })).toThrow();
  });

  it('SkillListItem carries agent_count and nullable rates', async () => {
    const { SkillListItem } = await import('@devdigest/shared');
    const parsed = SkillListItem.parse({ ...skill, agent_count: 3, pull_rate: null, accept_rate: null });
    expect(parsed.agent_count).toBe(3);
    expect(parsed.pull_rate).toBeNull();
  });

  it('SkillDetail lists the agents using the skill', async () => {
    const { SkillDetail } = await import('@devdigest/shared');
    const parsed = SkillDetail.parse({ ...skill, agents: [{ id: 'a1', name: 'Security Reviewer' }] });
    expect(parsed.agents).toHaveLength(1);
  });

  it('SkillVersion allows a null note; SkillVersionDetail adds the body', async () => {
    const { SkillVersion, SkillVersionDetail } = await import('@devdigest/shared');
    const v = { version: 1, note: null, created_at: '2026-03-02T00:00:00.000Z', is_current: false };
    expect(() => SkillVersion.parse(v)).not.toThrow();
    expect(SkillVersionDetail.parse({ ...v, body: 'x' }).body).toBe('x');
  });

  it('UpdateSkillInput is a partial CreateSkillInput with an optional note', async () => {
    const { CreateSkillInput, UpdateSkillInput } = await import('@devdigest/shared');
    expect(() => CreateSkillInput.parse({ name: 'a', description: 'd', type: 'custom', body: 'b' })).not.toThrow();
    expect(UpdateSkillInput.parse({ note: 'n' }).note).toBe('n');
  });
});

describe('agent skill contracts', () => {
  const agent = {
    id: 'a1',
    name: 'Test Quality Reviewer',
    description: 'd',
    provider: 'openai',
    model: 'gpt-4o-mini',
    system_prompt: 'p',
    enabled: true,
    version: 1,
  };

  it('AgentSkillLink carries the per-agent enabled flag', async () => {
    const { AgentSkillLink } = await import('@devdigest/shared');
    expect(AgentSkillLink.parse({ agent_id: 'a', skill_id: 's', order: 0, enabled: false }).enabled).toBe(false);
    expect(AgentSkillLink.safeParse({ agent_id: 'a', skill_id: 's', order: 0 }).success).toBe(false);
  });

  it('AgentListItem adds skill_count to the agent', async () => {
    const { AgentListItem } = await import('@devdigest/shared');
    expect(AgentListItem.parse({ ...agent, skill_count: 4 }).skill_count).toBe(4);
  });

  it('SetAgentSkillsInput is the ordered list of links', async () => {
    const { SetAgentSkillsInput } = await import('@devdigest/shared');
    expect(SetAgentSkillsInput.parse({ links: [{ skill_id: 's', enabled: true }] }).links).toHaveLength(1);
  });
});

describe('convention contracts', () => {
  const row = {
    id: 'c1',
    rule: 'Use named exports',
    evidence_path: 'src/a.ts',
    evidence_snippet: 'export const a = 1;',
    confidence: 0.8,
    accepted: false,
    rejected: false,
    category: null,
    evidence_start_line: 3,
    evidence_end_line: null,
  };

  it('ConventionCandidate accepts the new fields', async () => {
    const { ConventionCandidate } = await import('@devdigest/shared');
    expect(ConventionCandidate.parse(row)).toEqual(row);
    expect(ConventionCandidate.safeParse({ ...row, rejected: undefined }).success).toBe(false);
  });

  it('ConventionList, UpdateConventionInput and the extracted skill source parse', async () => {
    const { ConventionList, UpdateConventionInput, ImportedSkillSource } = await import('@devdigest/shared');
    expect(ConventionList.parse({ candidates: [row], last_scan_at: null }).candidates).toHaveLength(1);
    expect(UpdateConventionInput.parse({ decision: 'rejected' }).decision).toBe('rejected');
    expect(UpdateConventionInput.safeParse({ decision: 'maybe' }).success).toBe(false);
    expect(ImportedSkillSource.parse('extracted')).toBe('extracted');
  });
});

describe('intent layer contracts', () => {
  it('Intent defaults confidence to low and sources to empty; rejects unknown confidence', async () => {
    const { Intent } = await import('@devdigest/shared');
    const parsed = Intent.parse({ intent: 'Add X', in_scope: ['a'], out_of_scope: ['b'] });
    expect(parsed.confidence).toBe('low');
    expect(parsed.sources).toEqual([]);
    expect(Intent.safeParse({ intent: 'Add X', in_scope: [], out_of_scope: [], confidence: 'certain' }).success).toBe(
      false,
    );
  });

  it('PrIntentRecord accepts a full record with stale and a null cost', async () => {
    const { PrIntentRecord } = await import('@devdigest/shared');
    const record = PrIntentRecord.parse({
      pr_id: 'pr1',
      intent: 'Add X',
      in_scope: ['a'],
      out_of_scope: [],
      confidence: 'high',
      sources: [{ kind: 'issue', ref: '#7', status: 'read', chars: 120 }],
      provider: 'openrouter',
      model: 'deepseek/deepseek-v4-flash',
      head_sha: 'abc1234',
      stale: true,
      updated_at: '2026-12-10T10:00:00.000Z',
      cost_usd: null,
    });
    expect(record.stale).toBe(true);
    expect(record.cost_usd).toBeNull();
    expect(record.sources[0]?.kind).toBe('issue');
  });

  it('PromptAssembly carries the optional intent section', async () => {
    const { PromptAssembly } = await import('@devdigest/shared');
    expect(PromptAssembly.parse({ system: 's', user: 'u', intent: 'x' }).intent).toBe('x');
    expect(PromptAssembly.parse({ system: 's', user: 'u' }).intent).toBeUndefined();
  });

  it('SetContextInput refuses a duplicate and 101 paths, accepts 0 and 100', async () => {
    const { SetContextInput, MAX_CONTEXT_DOCUMENTS } = await import('@devdigest/shared');
    const repo_id = '3f0c1f0e-6a3c-4f55-9a53-1d1f1f3f8a11';
    const paths = (n: number) => Array.from({ length: n }, (_, i) => `docs/d${i}.md`);
    expect(MAX_CONTEXT_DOCUMENTS).toBe(100);
    expect(SetContextInput.safeParse({ repo_id, paths: [] }).success).toBe(true);
    expect(SetContextInput.safeParse({ repo_id, paths: paths(100) }).success).toBe(true);
    expect(SetContextInput.safeParse({ repo_id, paths: paths(101) }).success).toBe(false);
    expect(SetContextInput.safeParse({ repo_id, paths: ['docs/a.md', 'docs/a.md'] }).success).toBe(false);
    expect(SetContextInput.safeParse({ repo_id, paths: [''] }).success).toBe(false);
  });

  it('RunTrace parses with and without project_context', async () => {
    const { RunTrace } = await import('@devdigest/shared');
    const base = {
      config: { agent: 'a', model: 'm' },
      stats: { duration_ms: 1, tokens_in: 1, tokens_out: 1, findings: 0, grounding: '0/0' },
      prompt_assembly: { system: 's', user: 'u' },
      tool_calls: [],
      raw_output: '',
      memory_pulled: [],
      specs_read: [],
      log: [],
    };
    expect(RunTrace.parse(base).project_context).toBeUndefined();
    const withDocs = RunTrace.parse({ ...base, project_context: [{ path: 'docs/a.md', tokens: 12 }] });
    expect(withDocs.project_context).toEqual([{ path: 'docs/a.md', tokens: 12 }]);
  });

  it('review_intent defaults to the cheap openrouter model', async () => {
    const { FEATURE_MODELS } = await import('@devdigest/shared');
    const def = FEATURE_MODELS.find((f) => f.id === 'review_intent');
    expect(def?.defaultProvider).toBe('openrouter');
    expect(def?.defaultModel).toBe('deepseek/deepseek-v4-flash');
  });

  it('risk_brief is the PR Brief feature on the cheap openrouter model (NFR-8)', async () => {
    const { FEATURE_MODELS } = await import('@devdigest/shared');
    const def = FEATURE_MODELS.find((f) => f.id === 'risk_brief');
    expect(def?.label).toBe('PR Brief');
    expect(def?.defaultProvider).toBe('openrouter');
    expect(def?.defaultModel).toBe('deepseek/deepseek-v4-flash');
  });
});

describe('PR Brief contract', () => {
  const brief = {
    head_sha: 'abc123',
    generated_at: '2026-12-15T10:00:00.000Z',
    summary: 'Adds the brief.',
    risks: [
      {
        kind: 'security',
        title: 'Token read',
        explanation: 'Reads a token.',
        severity: 'high',
        files: ['src/a.ts'],
      },
    ],
    review_focus: [{ path: 'src/a.ts', reason: 'Core change', line: 12 }],
    gaps: [
      { kind: 'no_intent' },
      { kind: 'files_cut', given: 40, total: 60 },
      { kind: 'findings_outdated', outdated: 1, total: 3 },
    ],
    based_on: { intent: false, files: 40, findings: 2 },
    provider: 'openrouter',
    model: 'deepseek/deepseek-v4-flash',
    tokens_in: 100,
    tokens_out: 50,
    cost_usd: null,
  };

  it('parses a full brief and a brief without risks', async () => {
    const { PrBrief } = await import('@devdigest/shared');
    expect(PrBrief.safeParse(brief).success).toBe(true);
    expect(PrBrief.safeParse({ ...brief, risks: [] }).success).toBe(true);
  });

  it('parses PrBriefState with and without a brief', async () => {
    const { PrBriefState } = await import('@devdigest/shared');
    const base = { generating: false, last_failure: null, outdated_reasons: [] };
    expect(PrBriefState.safeParse({ ...base, brief: null }).success).toBe(true);
    expect(
      PrBriefState.safeParse({
        generating: true,
        last_failure: { reason: 'timeout', at: '2026-12-15T10:00:00.000Z' },
        outdated_reasons: ['new_commits', 'new_review'],
        brief,
      }).success,
    ).toBe(true);
  });

  it('refuses an unknown risk kind, gap kind and failure reason', async () => {
    const { PrBrief, PrBriefState } = await import('@devdigest/shared');
    expect(
      PrBrief.safeParse({ ...brief, risks: [{ ...brief.risks[0], kind: 'magic' }] }).success,
    ).toBe(false);
    expect(PrBrief.safeParse({ ...brief, gaps: [{ kind: 'weird' }] }).success).toBe(false);
    expect(
      PrBriefState.safeParse({
        generating: false,
        last_failure: { reason: 'nope', at: 'x' },
        outdated_reasons: [],
        brief: null,
      }).success,
    ).toBe(false);
    expect(
      PrBriefState.safeParse({
        generating: false,
        last_failure: null,
        outdated_reasons: ['new_moon'],
        brief: null,
      }).success,
    ).toBe(false);
  });

  it('refuses a files_cut gap without numbers', async () => {
    const { PrBrief } = await import('@devdigest/shared');
    expect(PrBrief.safeParse({ ...brief, gaps: [{ kind: 'files_cut' }] }).success).toBe(false);
  });

  it('parses PrBriefStarted', async () => {
    const { PrBriefStarted } = await import('@devdigest/shared');
    expect(PrBriefStarted.parse({ status: 'generating' })).toEqual({ status: 'generating' });
  });
});
