import { describe, it, expect, vi, afterEach } from 'vitest';
import type { FeatureModelChoice, LLMProvider, PrDetail, StructuredRequest, StructuredResult } from '@devdigest/shared';
import { ConfigError } from '../src/platform/errors.js';
import { markUnusableAnswer } from '../src/platform/structured.js';
import { BriefService, type IntentStep } from '../src/modules/reviews/brief-service.js';
import type { BriefDeps, BriefPull, BriefRepo } from '../src/modules/reviews/ports.js';
import type { StoredIntent } from '../src/modules/reviews/domain.js';
import type { BriefReviewIn } from '../src/modules/reviews/domain/brief-facts.js';
import type { StoredBrief } from '../src/modules/reviews/domain/brief-record.js';

/** AC-5, AC-6, AC-10, AC-12 to AC-14, AC-18 to AC-20, AC-23, AC-34 to AC-38, AC-40, AC-47, AC-51, NFR-3, NFR-4: the generation, with in-memory deps. */

const WS = 'ws-1';
const PR = 'pr-1';
const HEAD = 'head-1';
const NEW_HEAD = 'head-2';

const PHRASES = {
  title: 'TITLE_UNIQUE_PHRASE',
  finding: 'FINDING_UNIQUE_PHRASE',
  answer: 'ANSWER_UNIQUE_PHRASE',
  error: 'ERROR_UNIQUE_PHRASE',
  intent: 'INTENT_UNIQUE_PHRASE',
};

const FILES = [
  { path: 'src/a.ts', additions: 10, deletions: 2 },
  { path: 'src/b.ts', additions: 3, deletions: 0 },
];

const goodAnswer = {
  summary: `Changes the API. ${PHRASES.answer}`,
  risks: [{ kind: 'security', title: 'Auth', explanation: 'Touches auth', severity: 'high', files: ['src/a.ts'] }],
  review_focus: [{ path: 'src/a.ts', reason: 'Core change', line: 4 }],
};

const storedIntent = (headSha: string | null): StoredIntent => ({
  prId: PR,
  intent: PHRASES.intent,
  inScope: ['a'],
  outOfScope: [],
  confidence: 'high',
  sources: [],
  provider: 'openrouter',
  model: 'm',
  headSha,
  inputHash: null,
  tokensIn: 0,
  tokensOut: 0,
  costUsd: null,
  updatedAt: new Date('2026-12-15T10:00:00Z'),
});

const detail = (over: Partial<PrDetail> = {}): PrDetail => ({
  number: 12,
  title: PHRASES.title,
  author: 'dev',
  branch: 'feat',
  base: 'main',
  head_sha: NEW_HEAD,
  additions: 1,
  deletions: 0,
  files_count: 3,
  status: 'open',
  files: [...FILES, { path: 'src/new.ts', additions: 4, deletions: 0 }],
  commits: [{ sha: NEW_HEAD, message: 'm', author: 'dev', committed_at: '2026-12-15T08:00:00Z', committer_date: '2026-12-15T08:00:00Z' }],
  ...over,
});

interface Opts {
  files?: { path: string; additions: number; deletions: number }[];
  reviews?: BriefReviewIn[];
  stored?: StoredBrief | null;
  intent?: StoredIntent | undefined;
  github?: () => Promise<PrDetail>;
  derive?: () => Promise<StoredIntent | undefined>;
  complete?: (req: StructuredRequest<unknown>) => Promise<Partial<StructuredResult<unknown>>>;
  llmOnceError?: Error;
  save?: 'ok' | 'false' | 'throw';
  choice?: FeatureModelChoice;
  lastReviewedSha?: string | null;
  freshness?: { intentUpdatedAt: Date | null; lastReviewAt: Date | null };
  pull?: Partial<BriefPull>;
}

function harness(opts: Opts = {}) {
  const calls = { github: 0, derive: 0, refresh: 0, model: 0, models: [] as string[], providers: [] as string[], requests: [] as StructuredRequest<unknown>[] };
  const logs: { obj: Record<string, unknown>; msg?: string }[] = [];
  const state = {
    pull: {
      id: PR,
      number: 12,
      title: PHRASES.title,
      headSha: HEAD,
      lastReviewedSha: opts.lastReviewedSha ?? null,
      repo: { owner: 'acme', name: 'shop' },
      ...opts.pull,
    } as BriefPull,
    files: opts.files ?? FILES,
    stored: opts.stored ?? null,
    intent: opts.intent,
    saves: 0,
  };
  const repo: BriefRepo = {
    getPull: async (ws, id) => (ws === WS && id === PR ? { ...state.pull } : undefined),
    listFiles: async () => state.files,
    listReviews: async () => opts.reviews ?? [],
    freshness: async () => opts.freshness ?? { intentUpdatedAt: null, lastReviewAt: null },
    read: async () => state.stored,
    save: async (_id, record) => {
      state.saves += 1;
      if (opts.save === 'throw') throw new Error(`db ${PHRASES.error}`);
      if (opts.save === 'false') return false;
      state.stored = record;
      return true;
    },
  };
  const provider: LLMProvider = {
    completeStructured: async (req: StructuredRequest<unknown>) => {
      calls.model += 1;
      calls.requests.push(req);
      const res = await (opts.complete ?? (async () => ({ data: goodAnswer, tokensIn: 1200, tokensOut: 300, costUsd: 0.0012 })))(req);
      return res as StructuredResult<never>;
    },
  } as unknown as LLMProvider;
  const deps: BriefDeps = {
    briefs: repo,
    intents: { get: async () => state.intent },
    featureModels: { featureModelOverride: async () => opts.choice },
    github: async () => ({
      getPullRequest: async () => {
        calls.github += 1;
        if (!opts.github) throw new Error('offline');
        return opts.github();
      },
    }),
    pullRefresh: {
      refreshFromGitHub: async (_id, d) => {
        calls.refresh += 1;
        state.pull.headSha = d.head_sha;
        state.pull.title = d.title;
        state.files = d.files.map((f) => ({ path: f.path, additions: f.additions, deletions: f.deletions }));
        return true;
      },
    },
    blastView: {
      get: async () => ({ stats: { symbols: 0, callers: 0, endpoints: 0, crons: 0 }, downstream: [], degraded: false, reason: null }),
    },
    llmOnce: async (id) => {
      if (opts.llmOnceError) throw opts.llmOnceError;
      calls.providers.push(id);
      return { provider, requests: () => calls.model };
    },
  };
  const step: IntentStep = {
    deriveForReview: async () => {
      calls.derive += 1;
      return opts.derive ? opts.derive() : undefined;
    },
  };
  const service = new BriefService(deps, step, {
    info: (obj, msg) => logs.push({ obj: obj as Record<string, unknown>, ...(msg !== undefined ? { msg } : {}) }),
    warn: (obj, msg) => logs.push({ obj: obj as Record<string, unknown>, ...(msg !== undefined ? { msg } : {}) }),
  });
  return { service, calls, logs, state, repo };
}
type Harness = ReturnType<typeof harness>;

async function generate(h: Harness): Promise<void> {
  await h.service.start(WS, PR);
  await vi.waitFor(async () => expect((await h.service.state(WS, PR)).generating).toBe(false), { timeout: 3000 });
}

/** Everything the service logged, as one text. */
const logged = (h: Harness): string => JSON.stringify(h.logs);

afterEach(() => {
  vi.useRealTimers();
});

describe('BriefService', () => {
  it('makes a brief from the refreshed facts and stores it with its provenance (AC-12, AC-22, AC-47, AC-51)', async () => {
    const h = harness({ github: async () => detail(), derive: async () => storedIntent(NEW_HEAD) });
    await generate(h);
    const state = await h.service.state(WS, PR);
    expect(state.last_failure).toBeNull();
    expect(state.brief).toMatchObject({
      head_sha: NEW_HEAD,
      summary: goodAnswer.summary,
      provider: 'openrouter',
      model: 'deepseek/deepseek-v4-flash',
      tokens_in: 1200,
      tokens_out: 300,
      cost_usd: 0.0012,
      based_on: { intent: true, files: 3, findings: 0 },
      gaps: [],
    });
    expect(state.brief!.risks[0]!.files).toEqual(['src/a.ts']);
    // the model saw the file that came with the new commit
    expect(JSON.stringify(h.calls.requests[0]!.messages)).toContain('src/new.ts');
    expect(h.state.pull.headSha).toBe(NEW_HEAD);
    expect(h.calls.model).toBe(1);
    expect(h.logs).toHaveLength(1);
    expect(h.logs[0]!.msg).toBe('pr brief: generated');
    expect(h.logs[0]!.obj).toMatchObject({
      prId: PR,
      outcome: 'brief',
      reason: null,
      gaps: [],
      briefRequests: 1,
      intent: 'derived',
      provider: 'openrouter',
      model: 'deepseek/deepseek-v4-flash',
      tokensIn: 1200,
      tokensOut: 300,
      costUsd: 0.0012,
    });
  });

  it('AC-6: two starts at once make one generation, one request, one log line', async () => {
    const h = harness({ github: async () => detail(), derive: async () => storedIntent(NEW_HEAD) });
    await Promise.all([h.service.start(WS, PR), h.service.start(WS, PR)]);
    expect((await h.service.state(WS, PR)).generating).toBe(true);
    await vi.waitFor(async () => expect((await h.service.state(WS, PR)).generating).toBe(false), { timeout: 3000 });
    expect(h.calls.model).toBe(1);
    expect(h.calls.github).toBe(1);
    expect(h.logs).toHaveLength(1);
  });

  it('404 for an unknown PR in start and state', async () => {
    const h = harness();
    await expect(h.service.start(WS, 'other')).rejects.toMatchObject({ statusCode: 404 });
    await expect(h.service.state(WS, 'other')).rejects.toMatchObject({ statusCode: 404 });
    await expect(h.service.start('other-ws', PR)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('AC-5, AC-39: reading the state makes no request to GitHub, the Intent or the model', async () => {
    const h = harness({ github: async () => detail() });
    await h.service.state(WS, PR);
    await h.service.state(WS, PR);
    expect(h.calls).toMatchObject({ github: 0, derive: 0, model: 0 });
  });

  describe('AC-35: no key', () => {
    it('ends with no_key, no model request, GitHub and the Intent untouched', async () => {
      const h = harness({ llmOnceError: new ConfigError('OPENROUTER_API_KEY is not configured'), github: async () => detail() });
      await generate(h);
      const state = await h.service.state(WS, PR);
      expect(state.last_failure).toMatchObject({ reason: 'no_key' });
      expect(state.brief).toBeNull();
      expect(h.calls).toMatchObject({ github: 0, derive: 0, model: 0, refresh: 0 });
      expect(h.logs[0]!.obj).toMatchObject({ outcome: 'failed', reason: 'no_key', briefRequests: 0 });
    });
  });

  describe('AC-13, AC-14: GitHub does not deliver', () => {
    it('GitHub throws: the stored files and the gap', async () => {
      const h = harness({ intent: storedIntent(HEAD) });
      await generate(h);
      const brief = (await h.service.state(WS, PR)).brief!;
      expect(brief.gaps).toEqual([{ kind: 'files_not_refreshed' }]);
      expect(brief.head_sha).toBe(HEAD);
      expect(brief.based_on.files).toBe(2);
    });

    it('GitHub has no token: the gap', async () => {
      const h = harness({ intent: storedIntent(HEAD), github: async () => { throw new ConfigError('GITHUB_TOKEN is not configured'); } });
      await generate(h);
      expect((await h.service.state(WS, PR)).brief!.gaps).toContainEqual({ kind: 'files_not_refreshed' });
    });

    it('GitHub hangs 21 s: the gap, and the late answer is never written', async () => {
      vi.useFakeTimers();
      let late: (d: PrDetail) => void = () => undefined;
      const h = harness({ intent: storedIntent(HEAD), github: () => new Promise<PrDetail>((r) => (late = r)) });
      await h.service.start(WS, PR);
      await vi.advanceTimersByTimeAsync(21_000);
      await vi.advanceTimersByTimeAsync(0);
      const state = await h.service.state(WS, PR);
      expect(state.generating).toBe(false);
      expect(state.brief!.gaps).toContainEqual({ kind: 'files_not_refreshed' });
      late(detail());
      await vi.advanceTimersByTimeAsync(10);
      expect(h.calls.refresh).toBe(0);
      expect(h.state.pull.headSha).toBe(HEAD);
    });

    it('no files and GitHub failing: no_files, 0 requests', async () => {
      const h = harness({ files: [] });
      await generate(h);
      expect((await h.service.state(WS, PR)).last_failure).toMatchObject({ reason: 'no_files' });
      expect(h.calls.model).toBe(0);
      expect(h.logs[0]!.obj).toMatchObject({ reason: 'no_files', briefRequests: 0 });
    });
  });

  describe('AC-18 to AC-20: the Intent', () => {
    it('a current Intent is reused: the step is not called', async () => {
      const h = harness({ intent: storedIntent(HEAD) });
      await generate(h);
      expect(h.calls.derive).toBe(0);
      expect(h.calls.model).toBe(1);
      expect(h.logs[0]!.obj).toMatchObject({ intent: 'reused' });
      expect(JSON.stringify(h.calls.requests[0]!.messages)).toContain(PHRASES.intent);
      expect((await h.service.state(WS, PR)).brief!.based_on.intent).toBe(true);
    });

    it('no Intent or an older one: derived before the request, its text is in the request', async () => {
      for (const intent of [undefined, storedIntent('older')]) {
        const h = harness({ intent, derive: async () => storedIntent(HEAD) });
        await generate(h);
        expect(h.calls.derive).toBe(1);
        expect(JSON.stringify(h.calls.requests[0]!.messages)).toContain(PHRASES.intent);
        expect(h.logs[0]!.obj).toMatchObject({ intent: 'derived' });
      }
    });

    const withoutIntent = async (h: Harness) => {
      await generate(h);
      const brief = (await h.service.state(WS, PR)).brief!;
      expect(brief.gaps).toContainEqual({ kind: 'no_intent' });
      expect(brief.based_on.intent).toBe(false);
      expect(JSON.stringify(h.calls.requests[0]!.messages)).not.toContain(PHRASES.intent);
      expect(h.logs[0]!.obj).toMatchObject({ intent: 'missing' });
    };

    it('the step gives nothing: the gap, no Intent text', async () => {
      await withoutIntent(harness({ intent: storedIntent('older'), derive: async () => undefined }));
    });

    it('the step gives an Intent of another commit: the gap', async () => {
      await withoutIntent(harness({ intent: storedIntent('older'), derive: async () => storedIntent('older') }));
    });

    it('the step fails: the gap', async () => {
      await withoutIntent(harness({ derive: async () => { throw new Error('boom'); } }));
    });

    it('the step hangs 61 s: the gap', async () => {
      vi.useFakeTimers();
      const h = harness({ derive: () => new Promise<StoredIntent | undefined>(() => undefined) });
      await h.service.start(WS, PR);
      await vi.advanceTimersByTimeAsync(61_000);
      await vi.advanceTimersByTimeAsync(0);
      const brief = (await h.service.state(WS, PR)).brief!;
      expect(brief.gaps).toContainEqual({ kind: 'no_intent' });
    });
  });

  describe('AC-23, AC-36, AC-37, AC-38: failures of the request', () => {
    const cases: [string, Opts, string, number][] = [
      ['model_error for a failing request', { complete: async () => { throw new Error(`HTTP 429 ${PHRASES.error}`); } }, 'model_error', 1],
      ['invalid_output for an unusable answer, usage kept', { complete: async () => { throw markUnusableAnswer(new Error('no json'), { tokensIn: 70, tokensOut: 9, costUsd: 0.001 }); } }, 'invalid_output', 1],
      ['invalid_output when no focus item is left', { complete: async () => ({ data: { ...goodAnswer, review_focus: [{ path: 'src/ghost.ts', reason: 'x', line: null }] }, tokensIn: 5, tokensOut: 6, costUsd: null }) }, 'invalid_output', 1],
    ];

    for (const [name, opts, reason, requests] of cases) {
      it(name, async () => {
        const h = harness({ ...opts, intent: storedIntent(HEAD) });
        await generate(h);
        const state = await h.service.state(WS, PR);
        expect(state.last_failure).toMatchObject({ reason });
        expect(state.brief).toBeNull();
        expect(h.logs[0]!.obj).toMatchObject({ outcome: 'failed', reason, briefRequests: requests });
      });
    }

    it('invalid_output keeps the reported usage; 0/0 means none', async () => {
      const a = harness({ intent: storedIntent(HEAD), complete: async () => { throw markUnusableAnswer(new Error('x'), { tokensIn: 70, tokensOut: 9, costUsd: 0.001 }); } });
      await generate(a);
      expect(a.logs[0]!.obj).toMatchObject({ tokensIn: 70, tokensOut: 9, costUsd: 0.001 });
      const b = harness({ intent: storedIntent(HEAD), complete: async () => { throw markUnusableAnswer(new Error('x'), { tokensIn: 0, tokensOut: 0, costUsd: null }); } });
      await generate(b);
      expect(b.logs[0]!.obj).toMatchObject({ tokensIn: null, tokensOut: null, costUsd: null });
    });

    it('usage 0/0 of a good answer is stored as null tokens and cost', async () => {
      const h = harness({ intent: storedIntent(HEAD), complete: async () => ({ data: goodAnswer, tokensIn: 0, tokensOut: 0, costUsd: 0 }) });
      await generate(h);
      expect((await h.service.state(WS, PR)).brief).toMatchObject({ tokens_in: null, tokens_out: null, cost_usd: null });
    });

    it('timeout when the request gets no answer in 90 s', async () => {
      vi.useFakeTimers();
      const h = harness({ intent: storedIntent(HEAD), complete: () => new Promise(() => undefined) });
      await h.service.start(WS, PR);
      await vi.advanceTimersByTimeAsync(90_000);
      await vi.advanceTimersByTimeAsync(0);
      expect((await h.service.state(WS, PR)).last_failure).toMatchObject({ reason: 'timeout' });
      expect(h.logs[0]!.obj).toMatchObject({ reason: 'timeout', briefRequests: 1 });
    });

    it('a failure keeps the old brief; the next start clears the failure; a brief never has one', async () => {
      const old: StoredBrief = {
        brief: {
          head_sha: HEAD,
          generated_at: '2026-12-15T09:00:00.000Z',
          summary: 'old',
          risks: [],
          review_focus: [{ path: 'src/a.ts', reason: 'r', line: null }],
          gaps: [],
          based_on: { intent: true, files: 2, findings: 0 },
          provider: 'openrouter',
          model: 'm',
          tokens_in: 1,
          tokens_out: 1,
          cost_usd: null,
        },
        factsAt: '2026-12-15T09:00:00.000Z',
      };
      let fail = true;
      const h = harness({
        stored: old,
        intent: storedIntent(HEAD),
        complete: async () => {
          if (fail) throw new Error('boom');
          return { data: goodAnswer, tokensIn: 1, tokensOut: 1, costUsd: null };
        },
      });
      await generate(h);
      let state = await h.service.state(WS, PR);
      expect(state.last_failure).toMatchObject({ reason: 'model_error' });
      expect(state.brief?.summary).toBe('old');

      fail = false;
      await h.service.start(WS, PR);
      expect((await h.service.state(WS, PR)).last_failure).toBeNull();
      await vi.waitFor(async () => expect((await h.service.state(WS, PR)).generating).toBe(false), { timeout: 3000 });
      state = await h.service.state(WS, PR);
      expect(state.last_failure).toBeNull();
      expect(state.brief?.summary).toBe(goodAnswer.summary);
    });
  });

  describe('internal: the brief cannot be stored', () => {
    for (const save of ['false', 'throw'] as const) {
      it(`save ${save}: internal, the old brief stays`, async () => {
        const h = harness({ intent: storedIntent(HEAD), save });
        await generate(h);
        const state = await h.service.state(WS, PR);
        expect(state.last_failure).toMatchObject({ reason: 'internal' });
        expect(state.brief).toBeNull();
        expect(h.logs[0]!.obj).toMatchObject({ outcome: 'failed', reason: 'internal' });
        expect(logged(h)).not.toContain(PHRASES.error);
      });
    }
  });

  it('NFR-3: GitHub, the Intent and the model never answer: the end within 180 s, reason timeout', async () => {
    vi.useFakeTimers();
    const never = () => new Promise<never>(() => undefined);
    const h = harness({ github: never, derive: never, complete: never });
    await h.service.start(WS, PR);
    await vi.advanceTimersByTimeAsync(180_000);
    await vi.advanceTimersByTimeAsync(0);
    const state = await h.service.state(WS, PR);
    expect(state.generating).toBe(false);
    expect(state.last_failure).toMatchObject({ reason: 'timeout' });
    expect(h.logs[0]!.obj).toMatchObject({ gaps: ['no_intent', 'files_not_refreshed'] });
  });

  it('NFR-4: no text of the title, a finding, the answer or an error reaches the log', async () => {
    const review: BriefReviewIn = {
      reviewId: 'r',
      agentId: 'a',
      startedAt: new Date('2026-12-15T09:00:00Z'),
      findings: [{ file: 'src/a.ts', startLine: 4, severity: 'WARNING', title: PHRASES.finding, dismissed: false }],
    };
    const ok = harness({ reviews: [review], intent: storedIntent(HEAD) });
    await generate(ok);
    const failing = harness({ reviews: [review], intent: storedIntent(HEAD), complete: async () => { throw new Error(`provider said ${PHRASES.error} ${PHRASES.answer}`); } });
    await generate(failing);
    const unusable = harness({ intent: storedIntent(HEAD), complete: async () => { throw markUnusableAnswer(new Error(PHRASES.error), { tokensIn: 1, tokensOut: 1, costUsd: null }); } });
    await generate(unusable);
    for (const h of [ok, failing, unusable]) {
      for (const phrase of Object.values(PHRASES)) expect(logged(h)).not.toContain(phrase);
    }
    // they did reach the model
    expect(JSON.stringify(ok.calls.requests[0]!.messages)).toContain(PHRASES.finding);
    expect(JSON.stringify(ok.calls.requests[0]!.messages)).toContain(PHRASES.title);
  });

  it('AC-47: 3 findings, 2 of them possibly outdated, are counted in the log and the gap (AC-50)', async () => {
    const mk = (id: string, agent: string, start: string, line: number): BriefReviewIn => ({
      reviewId: id,
      agentId: agent,
      startedAt: new Date(start),
      findings: [{ file: 'src/a.ts', startLine: line, severity: 'WARNING', title: `t${line}`, dismissed: false }],
    });
    const h = harness({
      intent: storedIntent(HEAD),
      lastReviewedSha: HEAD,
      reviews: [mk('r1', 'a1', '2026-12-15T09:30:00Z', 1)],
    });
    // GitHub offline: the commit dates are not known, so every finding is possibly outdated
    await generate(h);
    expect(h.logs[0]!.obj).toMatchObject({ findings: 1, findingsOutdated: 1 });
    const h2 = harness({
      intent: storedIntent(HEAD),
      lastReviewedSha: HEAD,
      github: async () => detail({ head_sha: HEAD, commits: [{ sha: HEAD, message: 'm', author: 'd', committer_date: '2026-12-15T09:00:00Z' }] }),
      reviews: [mk('r1', 'a1', '2026-12-15T09:30:00Z', 1), mk('r2', 'a2', '2026-12-15T08:30:00Z', 2), mk('r3', 'a3', '2026-12-15T08:00:00Z', 3)],
    });
    await generate(h2);
    expect(h2.logs[0]!.obj).toMatchObject({ findings: 3, findingsOutdated: 2 });
    expect((await h2.service.state(WS, PR)).brief!.gaps).toContainEqual({ kind: 'findings_outdated', outdated: 2, total: 3 });
  });

  it('AC-34: the stored choice and the default reach llmOnce and the request', async () => {
    const def = harness({ intent: storedIntent(HEAD) });
    await generate(def);
    expect(def.calls.providers).toEqual(['openrouter']);
    expect(def.calls.requests[0]).toMatchObject({ model: 'deepseek/deepseek-v4-flash', maxRetries: 0, temperature: 0 });

    const chosen = harness({ intent: storedIntent(HEAD), choice: { provider: 'anthropic', model: 'claude-x' } as FeatureModelChoice });
    await generate(chosen);
    expect(chosen.calls.providers).toEqual(['anthropic']);
    expect(chosen.calls.requests[0]).toMatchObject({ model: 'claude-x' });
    expect((await chosen.service.state(WS, PR)).brief).toMatchObject({ provider: 'anthropic', model: 'claude-x' });
  });

  it('AC-40: state reports the reasons the brief is out of date', async () => {
    const h = harness({ intent: storedIntent(HEAD), freshness: { intentUpdatedAt: null, lastReviewAt: null } });
    await generate(h);
    expect((await h.service.state(WS, PR)).outdated_reasons).toEqual([]);

    const stale = harness({ stored: h.state.stored, freshness: { intentUpdatedAt: new Date('2099-01-01'), lastReviewAt: new Date('2099-01-01') } });
    stale.state.pull.headSha = 'moved';
    expect((await stale.service.state(WS, PR)).outdated_reasons).toEqual(['new_commits', 'new_intent', 'new_review']);
    const none = harness({});
    expect((await none.service.state(WS, PR)).outdated_reasons).toEqual([]);
  });

  it('a generation that ends while the state is read: never "not generating" without its brief', async () => {
    let release: () => void = () => undefined;
    const answered = new Promise<void>((resolve) => (release = resolve));
    const h = harness({
      intent: storedIntent(HEAD),
      complete: async () => {
        await answered;
        return { data: goodAnswer, tokensIn: 1, tokensOut: 1, costUsd: null };
      },
    });
    await h.service.start(WS, PR);
    await vi.waitFor(() => expect(h.calls.model).toBe(1));
    const read = h.repo.read;
    h.repo.read = async (id) => {
      const before = await read(id); // the row as it was, the answer of the database arrives after the end
      release();
      await vi.waitFor(() => expect(h.logs).toHaveLength(1));
      return before;
    };
    expect(await h.service.state(WS, PR)).toMatchObject({ generating: true, last_failure: null, brief: null });

    h.repo.read = read;
    const state = await h.service.state(WS, PR);
    expect(state.generating).toBe(false);
    expect(state.brief?.summary).toBe(goodAnswer.summary);
  });

  it('AC-10: a new service (a restart) reports not generating and the earlier brief', async () => {
    const h = harness({ intent: storedIntent(HEAD) });
    await generate(h);
    const restarted = harness({ stored: h.state.stored });
    const state = await restarted.service.state(WS, PR);
    expect(state.generating).toBe(false);
    expect(state.brief?.summary).toBe(goodAnswer.summary);
  });
});
