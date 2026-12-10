import { describe, it, expect, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FeatureModelChoice, IssueMeta, LLMProvider, StructuredRequest } from '@devdigest/shared';
import { IntentService } from '../src/modules/reviews/intent-service.js';
import {
  contentFromAddedPatch,
  isStale,
  toPromptIntent,
  type NewStoredIntent,
  type PullForIntent,
  type StoredIntent,
} from '../src/modules/reviews/domain.js';
import type { IntentDeps, IntentEvents, IntentRepo, Log } from '../src/modules/reviews/ports.js';
import { MockClosingIssueReader, MockGitRefReader, MockLLMProvider } from '../src/adapters/mocks.js';
import { AppError, ConfigError, NotFoundError } from '../src/platform/errors.js';

/**
 * Intent layer — the `IntentService` use case, hermetic: in-memory ports built
 * from domain types, a stub LLM, no database, no network.
 */

const PR_ID = 'pr-1';
const WS = 'ws-1';
const HEAD = 'a1b2c3d4e5f6a7b8c9d0a1b2c3d4e5f6a7b8c9d0';

const SUBSTANTIVE =
  'This change adds a token-bucket rate limiter to the public API so that a single client cannot exhaust the shared worker pool.';

const DRAFT = {
  intent: 'Add a rate limiter to the public API.',
  in_scope: ['token bucket'],
  out_of_scope: ['admin API'],
  confidence: 'medium',
};

type FileRow = { path: string; additions: number; deletions: number; patch: string | null };

class MemoryIntentRepo implements IntentRepo {
  pulls = new Map<string, PullForIntent>();
  commits = new Map<string, string[]>();
  files = new Map<string, FileRow[]>();
  store = new Map<string, StoredIntent>();
  upserts: NewStoredIntent[] = [];
  failUpsert = false;

  async getPull(workspaceId: string, prId: string) {
    return workspaceId === WS ? this.pulls.get(prId) : undefined;
  }
  async listCommitMessages(prId: string, limit: number) {
    return (this.commits.get(prId) ?? []).slice(0, limit);
  }
  async listFiles(prId: string) {
    return this.files.get(prId) ?? [];
  }
  async get(prId: string) {
    return this.store.get(prId);
  }
  async upsert(prId: string, value: NewStoredIntent) {
    if (this.failUpsert) throw new Error('db down');
    this.upserts.push(value);
    const stored: StoredIntent = { ...value, prId, updatedAt: new Date('2026-12-10T10:00:00Z') };
    this.store.set(prId, stored);
    return stored;
  }
}

function pullOf(over: Partial<PullForIntent> = {}): PullForIntent {
  return {
    id: PR_ID,
    number: 482,
    title: 'Add rate limiting',
    body: SUBSTANTIVE,
    branch: 'feat/rate-limit',
    headSha: HEAD,
    repo: { owner: 'acme', name: 'api', clonePath: null },
    ...over,
  };
}

interface Harness {
  service: IntentService;
  /** The review-path entry point with this harness's event collector. */
  derive(): Promise<StoredIntent | undefined>;
  repo: MemoryIntentRepo;
  llm: MockLLMProvider;
  events: { kind: string; msg: string; data?: unknown }[];
  logs: { level: string; obj: unknown; msg?: string }[];
  llmRequests: string[];
  issueRequests: number[];
  closing: MockClosingIssueReader;
  refReader: MockGitRefReader;
  structuredCalls(): { req: StructuredRequest<unknown> }[];
  userMessage(call?: number): string;
}

function setup(
  opts: {
    pull?: Partial<PullForIntent>;
    draft?: unknown;
    refFiles?: Record<string, string>;
    closing?: { owner: string; name: string; number: number }[] | Error;
    issue?: (n: number) => IssueMeta | Error;
    githubThrows?: boolean;
    override?: FeatureModelChoice;
    llmFactory?: (id: string) => Promise<LLMProvider>;
    files?: FileRow[];
    commits?: string[];
  } = {},
): Harness {
  const repo = new MemoryIntentRepo();
  repo.pulls.set(PR_ID, pullOf(opts.pull));
  repo.commits.set(PR_ID, opts.commits ?? ['Add limiter']);
  repo.files.set(PR_ID, opts.files ?? [{ path: 'src/limiter.ts', additions: 10, deletions: 1, patch: null }]);

  const llm = new MockLLMProvider('openai', { structuredBySchema: { PrIntent: opts.draft ?? DRAFT } });
  const refReader = new MockGitRefReader(opts.refFiles ?? {});
  const closing = new MockClosingIssueReader(opts.closing ?? []);
  const llmRequests: string[] = [];
  const issueRequests: number[] = [];
  const events: Harness['events'] = [];
  const logs: Harness['logs'] = [];

  const deps: IntentDeps = {
    intents: repo,
    featureModels: { featureModelOverride: async () => opts.override },
    gitRefReader: refReader,
    closingIssues: async () => closing,
    github: async () => {
      if (opts.githubThrows) throw new ConfigError('GITHUB_TOKEN is not configured');
      return {
        getIssue: async (_repo, n) => {
          issueRequests.push(n);
          const r = opts.issue ? opts.issue(n) : { number: n, title: `Issue ${n}`, body: `Body of issue ${n}`, state: 'open' };
          if (r instanceof Error) throw r;
          return r;
        },
      };
    },
    llm: async (id) => {
      llmRequests.push(id);
      if (opts.llmFactory) return opts.llmFactory(id);
      return llm;
    },
  };
  const evs: IntentEvents = {
    info: (msg, data) => void events.push({ kind: 'info', msg, data }),
    tool: (msg, data) => void events.push({ kind: 'tool', msg, data }),
    result: (msg, data) => void events.push({ kind: 'result', msg, data }),
  };
  const log: Log = {
    info: (obj, msg) => void logs.push({ level: 'info', obj, msg }),
    warn: (obj, msg) => void logs.push({ level: 'warn', obj, msg }),
  };
  const service = new IntentService(deps, log);
  const structuredCalls = () =>
    llm.calls.filter((c) => c.method === 'completeStructured') as unknown as { req: StructuredRequest<unknown> }[];
  const userMessage = (call = 0) =>
    structuredCalls()[call]!.req.messages.filter((m) => m.role === 'user').map((m) => m.content).join('\n');
  const derive = () => service.deriveForReview(WS, PR_ID, evs);
  return { service, derive, repo, llm, events, logs, llmRequests, issueRequests, closing, refReader, structuredCalls, userMessage };
}

const sourceOf = (s: StoredIntent | undefined, kind: string, ref?: string) =>
  s?.sources.find((x) => x.kind === kind && (ref === undefined || x.ref === ref));

const temps: string[] = [];
afterEach(async () => {
  for (const d of temps.splice(0)) await rm(d, { recursive: true, force: true });
});

describe('IntentService.deriveForReview', () => {
  it('AC1: derives and stores every field; the same input is served from the cache; a changed input is not', async () => {
    const h = setup();

    const first = await h.derive();

    expect(first).toBeDefined();
    expect(h.repo.upserts).toHaveLength(1);
    const saved = h.repo.upserts[0]!;
    expect(saved).toMatchObject({
      intent: DRAFT.intent,
      inScope: DRAFT.in_scope,
      outOfScope: DRAFT.out_of_scope,
      confidence: 'medium',
      provider: 'openrouter',
      model: 'deepseek/deepseek-v4-flash',
      headSha: HEAD,
      tokensIn: 100,
      tokensOut: 50,
      costUsd: 0.001,
    });
    expect(saved.inputHash).toMatch(/^[0-9a-f]{64}$/);
    expect(saved.sources.map((s) => s.kind)).toEqual(['description', 'commits', 'branch', 'files']);
    expect(h.llmRequests).toEqual(['openrouter']);
    expect(h.structuredCalls()).toHaveLength(1);
    expect(h.structuredCalls()[0]!.req.schemaName).toBe('PrIntent');

    // Same input again: no new model call, the log says so.
    h.events.length = 0;
    const second = await h.derive();
    expect(second?.inputHash).toBe(saved.inputHash);
    expect(h.structuredCalls()).toHaveLength(1);
    expect(h.repo.upserts).toHaveLength(1);
    expect(h.events.some((e) => e.msg.includes('from cache'))).toBe(true);

    // A new head SHA changes the hash.
    h.repo.pulls.set(PR_ID, pullOf({ headSha: 'b'.repeat(40) }));
    await h.derive();
    expect(h.structuredCalls()).toHaveLength(2);

    // A changed description changes the hash.
    h.repo.pulls.set(PR_ID, pullOf({ headSha: 'b'.repeat(40), body: `${SUBSTANTIVE} Also covers retries.` }));
    await h.derive();
    expect(h.structuredCalls()).toHaveLength(3);

    // A forced recompute bypasses an unchanged hash.
    const again = await h.service.recompute(WS, PR_ID);
    expect(h.structuredCalls()).toHaveLength(4);
    expect(again.stale).toBe(false);
  });

  it('AC2/AC5: no description, ticket or document: confidence is low even when the model claims high', async () => {
    const h = setup({ pull: { body: '' }, draft: { ...DRAFT, confidence: 'high' } });

    const intent = await h.derive();

    expect(intent?.confidence).toBe('low');
    expect(intent?.sources.map((s) => [s.kind, s.status])).toEqual([
      ['commits', 'read'],
      ['branch', 'read'],
      ['files', 'read'],
    ]);
  });

  it('AC3: a plan linked from the description is read at the head SHA; an external link is only recorded', async () => {
    const h = setup({
      pull: { body: `Implements [the plan](specs/x/plan.md), see https://notion.so/p?secret=1 for background.` },
      refFiles: { [`${HEAD}:specs/x/plan.md`]: '# Plan\nPLAN-BODY-TEXT' },
    });

    const intent = await h.derive();

    expect(h.userMessage()).toContain('PLAN-BODY-TEXT');
    expect(sourceOf(intent, 'doc', 'specs/x/plan.md')).toMatchObject({ status: 'read' });
    expect(sourceOf(intent, 'doc', 'https://notion.so/p')).toEqual({
      kind: 'doc',
      ref: 'https://notion.so/p',
      status: 'skipped_external',
      chars: 0,
    });
    expect(JSON.stringify(intent?.sources)).not.toContain('secret=1');
    expect(intent?.confidence).toBe('medium'); // the model said medium; the code allows high
    // Nothing is fetched from the link: `IntentDeps` has no URL fetcher to fetch it with.
  });

  it('AC3: a document the sources justify as read lifts the ceiling to high', async () => {
    const h = setup({
      pull: { body: 'See specs/x/plan.md' },
      refFiles: { [`${HEAD}:specs/x/plan.md`]: 'plan' },
      draft: { ...DRAFT, confidence: 'high' },
    });
    const intent = await h.derive();
    expect(intent?.confidence).toBe('high');
  });

  it('AC3: fallbacks for a document: the clone working tree, then the patch of a file added in the PR, then not_found', async () => {
    // 1. working tree of the clone
    const dir = await mkdtemp(join(tmpdir(), 'dd-intent-'));
    temps.push(dir);
    await mkdir(join(dir, 'specs', 'x'), { recursive: true });
    await writeFile(join(dir, 'specs', 'x', 'plan.md'), 'WORKTREE-PLAN-TEXT');
    const a = setup({ pull: { body: 'See specs/x/plan.md', repo: { owner: 'acme', name: 'api', clonePath: dir } } });
    const ia = await a.derive();
    expect(sourceOf(ia, 'doc', 'specs/x/plan.md')?.status).toBe('read');
    expect(a.userMessage()).toContain('WORKTREE-PLAN-TEXT');

    // 2. the added-file patch
    const b = setup({
      pull: { body: 'See specs/x/plan.md' },
      files: [{ path: 'specs/x/plan.md', additions: 2, deletions: 0, patch: '@@ -0,0 +1,2 @@\n+# Plan\n+PATCH-PLAN-TEXT' }],
    });
    const ib = await b.derive();
    expect(sourceOf(ib, 'doc', 'specs/x/plan.md')?.status).toBe('read');
    expect(b.userMessage()).toContain('PATCH-PLAN-TEXT');

    // 3. nowhere
    const c = setup({ pull: { body: 'See specs/x/plan.md' } });
    const ic = await c.derive();
    expect(sourceOf(ic, 'doc', 'specs/x/plan.md')).toMatchObject({ status: 'not_found', chars: 0 });
    expect(ic?.confidence).not.toBe('high');
  });

  it('AC3: a patch that edits an existing file is not a document source', async () => {
    const h = setup({
      pull: { body: 'See specs/x/plan.md' },
      files: [{ path: 'specs/x/plan.md', additions: 1, deletions: 1, patch: '@@ -1,2 +1,2 @@\n-old\n+new\n same' }],
    });
    const intent = await h.derive();
    expect(sourceOf(intent, 'doc', 'specs/x/plan.md')?.status).toBe('not_found');
  });

  it('AC4: the ticket comes from GitHub closing references, and is read', async () => {
    const h = setup({ closing: [{ owner: 'acme', name: 'api', number: 7 }] });

    const intent = await h.derive();

    expect(h.issueRequests).toEqual([7]);
    expect(sourceOf(intent, 'issue', '#7')).toMatchObject({ status: 'read' });
    expect(intent?.confidence).toBe('medium');
    expect(h.userMessage()).toContain('Body of issue 7');
  });

  it('AC4: with a read ticket the ceiling is high', async () => {
    const h = setup({ closing: [{ owner: 'acme', name: 'api', number: 7 }], draft: { ...DRAFT, confidence: 'high' } });
    expect((await h.derive())?.confidence).toBe('high');
  });

  it('AC4: when GitHub cannot say, a closing keyword in the description is used; a bare #N is not a ticket', async () => {
    const failing = setup({ closing: new Error('graphql down'), pull: { body: 'Fixes #8' } });
    const a = await failing.derive();
    expect(failing.issueRequests).toEqual([8]);
    expect(sourceOf(a, 'issue', '#8')?.status).toBe('read');

    const bare = setup({ pull: { body: 'see #9' } });
    const b = await bare.derive();
    expect(bare.issueRequests).toEqual([]);
    expect(b?.sources.some((s) => s.kind === 'issue')).toBe(false);
  });

  it('AC4: an issue of another repository is ignored; an unreadable issue is not_found and the step goes on', async () => {
    const other = setup({ closing: [{ owner: 'other', name: 'lib', number: 3 }] });
    const a = await other.derive();
    expect(other.issueRequests).toEqual([]);
    expect(a?.sources.some((s) => s.kind === 'issue')).toBe(false);

    const missing = setup({
      closing: [{ owner: 'acme', name: 'api', number: 7 }],
      issue: () => new Error('404'),
    });
    const b = await missing.derive();
    expect(b).toBeDefined();
    expect(sourceOf(b, 'issue', '#7')).toMatchObject({ status: 'not_found', chars: 0 });
    expect(b?.confidence).toBe('medium');
  });

  it('AC4: the documents linked from the ticket body are read too', async () => {
    const h = setup({
      closing: [{ owner: 'acme', name: 'api', number: 7 }],
      issue: (n) => ({ number: n, title: 't', body: 'Design: docs/design.md', state: 'open' }),
      refFiles: { [`${HEAD}:docs/design.md`]: 'DESIGN-TEXT' },
    });
    const intent = await h.derive();
    expect(sourceOf(intent, 'doc', 'docs/design.md')?.status).toBe('read');
    expect(h.userMessage()).toContain('DESIGN-TEXT');
  });

  it('AC7: no model key: the step yields nothing and says why; GitHub unavailable still derives', async () => {
    const noKey = setup({
      llmFactory: async () => {
        throw new ConfigError('OPENROUTER_API_KEY is not configured');
      },
    });
    expect(await noKey.derive()).toBeUndefined();
    const failure = noKey.events.find((e) => e.msg.includes('PR intent unavailable'));
    expect(failure?.msg).toContain('no_model_key');
    expect(failure?.data).toMatchObject({ code: 'no_model_key' });
    expect(noKey.repo.upserts).toHaveLength(0);
    expect(noKey.logs.some((l) => l.level === 'warn')).toBe(true);

    const noGithub = setup({ githubThrows: true, pull: { body: 'Fixes #5' } });
    const intent = await noGithub.derive();
    expect(intent).toBeDefined();
    expect(intent?.sources.some((s) => s.kind === 'issue')).toBe(true);
    expect(sourceOf(intent, 'issue', '#5')?.status).toBe('not_found');
  });

  it('AC7: a provider error: model_error; the review goes on without intent', async () => {
    const failing: LLMProvider = {
      id: 'openai',
      async completeStructured() {
        throw Object.assign(new Error('upstream 500'), { status: 500 });
      },
      async listModels() {
        return [];
      },
      async complete() {
        throw new Error('unused');
      },
      async embed() {
        return [];
      },
    };
    const h = setup({ llmFactory: async () => failing });
    expect(await h.derive()).toBeUndefined();
    const failure = h.events.find((e) => e.msg.includes('PR intent unavailable'));
    expect(failure?.msg).toContain('model_error');
    expect(failure?.data).toMatchObject({ code: 'model_error', status: 500 });
  });

  it('AC7: a failed save does not lose the intent for this review', async () => {
    const h = setup();
    h.repo.failUpsert = true;
    const intent = await h.derive();
    expect(intent?.intent).toBe(DRAFT.intent);
    expect(h.events.some((e) => e.msg.includes('persist_failed'))).toBe(true);
  });

  it('AC9: the workspace override picks provider and model', async () => {
    const h = setup({ override: { provider: 'openai', model: 'gpt-x' } });
    const intent = await h.derive();
    expect(h.llmRequests).toEqual(['openai']);
    expect(h.structuredCalls()[0]!.req.model).toBe('gpt-x');
    expect(intent).toMatchObject({ provider: 'openai', model: 'gpt-x' });
  });

  it('AC9: a different model is a different cache key', async () => {
    const h = setup();
    await h.derive();
    const a = h.repo.upserts[0]!.inputHash;
    const h2 = setup({ override: { provider: 'openai', model: 'gpt-x' } });
    await h2.derive();
    expect(h2.repo.upserts[0]!.inputHash).not.toBe(a);
  });

  it('AC11: no source text, model text or error text reaches a log event or a server log', async () => {
    const DESC = 'SECRET-DESC-7f3a';
    const ISSUE = 'SECRET-ISSUE-9c1b';
    const DOC = 'SECRET-DOC-5d2e';
    const BOOM = 'SECRET-ERR-1a8f';
    const failing: LLMProvider = {
      id: 'openai',
      async completeStructured() {
        throw new Error(`structured output failed on: ${DESC} ${ISSUE} ${DOC} ${BOOM}`);
      },
      async listModels() {
        return [];
      },
      async complete() {
        throw new Error('unused');
      },
      async embed() {
        return [];
      },
    };
    const body = `${DESC} Closes #7 and specs/x/plan.md`;
    const issue = (n: number): IssueMeta => ({ number: n, title: 'T', body: ISSUE, state: 'open' });
    const refFiles = { [`${HEAD}:specs/x/plan.md`]: DOC };

    const bad = setup({ pull: { body }, issue, refFiles, llmFactory: async () => failing, closing: [{ owner: 'acme', name: 'api', number: 7 }] });
    await bad.derive();
    await expect(bad.service.recompute(WS, PR_ID)).rejects.toBeInstanceOf(AppError);

    const good = setup({ pull: { body }, issue, refFiles, closing: [{ owner: 'acme', name: 'api', number: 7 }] });
    await good.derive();
    await good.derive(); // cache path

    for (const h of [bad, good]) {
      const dump = JSON.stringify({ events: h.events, logs: h.logs });
      for (const marker of [DESC, ISSUE, DOC, BOOM]) expect(dump).not.toContain(marker);
      expect(dump.length).toBeGreaterThan(50); // the dump really holds the events
    }
    // ...but the model did see the sources.
    expect(good.userMessage()).toContain(DOC);
  });

  it('logs one structured line per derivation with counts, never text', async () => {
    const h = setup();
    await h.derive();
    const line = h.logs.find((l) => l.level === 'info');
    expect(line?.obj).toMatchObject({
      prId: PR_ID,
      provider: 'openrouter',
      model: 'deepseek/deepseek-v4-flash',
      tokensIn: 100,
      tokensOut: 50,
      confidence: 'medium',
      cached: false,
    });
    expect((line?.obj as { sources: unknown }).sources).toEqual({ read: 4 });
  });
});

describe('IntentService.recompute', () => {
  it('AC7: maps a missing key to 409 intent_model_not_configured and a model failure to 502 intent_failed', async () => {
    const noKey = setup({
      llmFactory: async () => {
        throw new ConfigError('OPENROUTER_API_KEY is not configured');
      },
    });
    await expect(noKey.service.recompute(WS, PR_ID)).rejects.toMatchObject({
      code: 'intent_model_not_configured',
      statusCode: 409,
    });

    const broken: LLMProvider = {
      id: 'openai',
      async completeStructured() {
        throw new Error('boom');
      },
      async listModels() {
        return [];
      },
      async complete() {
        throw new Error('unused');
      },
      async embed() {
        return [];
      },
    };
    const bad = setup({ llmFactory: async () => broken });
    await expect(bad.service.recompute(WS, PR_ID)).rejects.toMatchObject({ code: 'intent_failed', statusCode: 502 });
  });

  it('a save failure is a 502 for an explicit recompute', async () => {
    const h = setup();
    h.repo.failUpsert = true;
    await expect(h.service.recompute(WS, PR_ID)).rejects.toMatchObject({ code: 'intent_failed', statusCode: 502 });
  });

  it('an unknown pull request is a NotFoundError', async () => {
    const h = setup();
    await expect(h.service.recompute(WS, 'nope')).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('IntentService.get', () => {
  it('null without a record; stale when the head moved; never calls the model or GitHub', async () => {
    const h = setup();
    expect(await h.service.get(WS, PR_ID)).toBeNull();

    await h.derive();
    const fresh = await h.service.get(WS, PR_ID);
    expect(fresh?.stale).toBe(false);

    h.repo.pulls.set(PR_ID, pullOf({ headSha: 'c'.repeat(40) }));
    expect((await h.service.get(WS, PR_ID))?.stale).toBe(true);

    h.llmRequests.length = 0;
    const closingCalls = h.closing.calls;
    const modelCalls = h.structuredCalls().length;
    await h.service.get(WS, PR_ID);
    expect(h.llmRequests).toEqual([]);
    expect(h.closing.calls).toBe(closingCalls);
    expect(h.structuredCalls()).toHaveLength(modelCalls);
  });

  it('an unknown or foreign pull request is a NotFoundError', async () => {
    const h = setup();
    await expect(h.service.get(WS, 'nope')).rejects.toBeInstanceOf(NotFoundError);
    await expect(h.service.get('other-ws', PR_ID)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('domain', () => {
  const stored = (over: Partial<StoredIntent> = {}): StoredIntent => ({
    prId: PR_ID,
    intent: 'i',
    inScope: ['a'],
    outOfScope: [],
    confidence: 'high',
    sources: [
      { kind: 'doc', ref: 'specs/x/plan.md', status: 'read', chars: 10 },
      { kind: 'doc', ref: 'specs/y/plan.md', status: 'not_found', chars: 0 },
      { kind: 'doc', ref: 'https://x.io/p', status: 'skipped_external', chars: 0 },
      { kind: 'commits', ref: '', status: 'read', chars: 5 },
      { kind: 'doc', ref: 'specs/z/plan.md', status: 'read', chars: 3 },
    ],
    provider: 'openrouter',
    model: 'm',
    headSha: HEAD,
    inputHash: 'h',
    tokensIn: 1,
    tokensOut: 1,
    costUsd: null,
    updatedAt: new Date(),
    ...over,
  });

  it('isStale: the head moved, or the head the intent was derived at is unknown', () => {
    expect(isStale(stored(), HEAD)).toBe(false);
    expect(isStale(stored(), 'other')).toBe(true);
    expect(isStale(stored({ headSha: null }), HEAD)).toBe(true);
  });

  it('toPromptIntent: derivedFrom lists each kind that was actually read, once', () => {
    expect(toPromptIntent(stored())).toEqual({
      intent: 'i',
      in_scope: ['a'],
      out_of_scope: [],
      confidence: 'high',
      derivedFrom: ['doc', 'commits'],
    });
  });

  it('contentFromAddedPatch: only the patch of a brand-new file yields content', () => {
    expect(contentFromAddedPatch('@@ -0,0 +1,2 @@\n+# Title\n+body')).toBe('# Title\nbody');
    expect(contentFromAddedPatch('@@ -0,0 +1 @@\n+one line\n\\ No newline at end of file')).toBe('one line');
    expect(contentFromAddedPatch('@@ -1,2 +1,2 @@\n-a\n+b\n c')).toBeNull();
    expect(contentFromAddedPatch('@@ -0,0 +1,2 @@\n+a\n b')).toBeNull();
    expect(contentFromAddedPatch('')).toBeNull();
    expect(contentFromAddedPatch(null)).toBeNull();
  });
});
