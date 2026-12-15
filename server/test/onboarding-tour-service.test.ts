import { describe, it, expect, vi, afterEach } from 'vitest';
import type { LLMProvider, StructuredRequest, StructuredResult } from '@devdigest/shared';
import { ConfigError } from '../src/platform/errors.js';
import { markUnusableAnswer } from '../src/platform/structured.js';
import type { SnapshotFile } from '../src/platform/ports.js';
import { OnboardingTourService } from '../src/modules/onboarding-tour/service.js';
import type { OnboardingTourDeps, OnboardingTourRepo, IndexGraph } from '../src/modules/onboarding-tour/ports.js';
import type { TourRecord } from '../src/modules/onboarding-tour/domain/record.js';

/** AC-10, AC-13, AC-15 to AC-17, AC-28, AC-31 to AC-33, AC-41 to AC-46, NFR-4: the generation, with in-memory deps. */

const WS = 'ws-1';
const REPO = 'repo-1';
const CLONE = '/clones/repo-1';
const COMMIT = 'c0ffee';

const PHRASES = {
  readme: 'README_UNIQUE_PHRASE',
  todo: 'TODO_UNIQUE_PHRASE',
  env: 'ENV_VALUE_PHRASE',
  answer: 'ANSWER_UNIQUE_PHRASE',
  error: 'ERROR_UNIQUE_PHRASE',
};

const PY_FILES: Record<string, string> = {
  'README.md': `# Demo\n${PHRASES.readme}`,
  'pyproject.toml': '[project]\nname = "demo"\n',
  'app/main.py': `def main():\n    pass\n# TODO: ${PHRASES.todo}\n`,
  '.env.example': `API_KEY=${PHRASES.env}\n`,
};

function snapshots(files: Record<string, string>, over: Partial<OnboardingTourDeps['repoSnapshots']> = {}): OnboardingTourDeps['repoSnapshots'] {
  const list: SnapshotFile[] = Object.entries(files).map(([path, text]) => ({ path, size: text.length, oid: `oid-${path}` }));
  return {
    headCommit: async () => COMMIT,
    listFiles: async () => list,
    readFiles: async (_clone, wanted) => new Map(wanted.filter((f) => f.path in files).map((f) => [f.path, files[f.path]!])),
    touchCounts: async () => new Map(),
    ...over,
  };
}

interface MemoryRepo extends OnboardingTourRepo {
  record: TourRecord | null;
  saves: number;
  failSaves: number;
  gone: boolean;
  cloneJob: boolean;
  clonePath: string | null;
}

function memoryRepo(over: Partial<MemoryRepo> = {}): MemoryRepo {
  const repo: MemoryRepo = {
    record: null,
    saves: 0,
    failSaves: 0,
    gone: false,
    cloneJob: false,
    clonePath: CLONE,
    getRepo: async (ws, id) => (ws === WS && id === REPO ? { id, clonePath: repo.clonePath } : undefined),
    cloneJobActive: async () => repo.cloneJob,
    read: async () => repo.record,
    save: async (_id, record) => {
      repo.saves += 1;
      if (repo.failSaves > 0) {
        repo.failSaves -= 1;
        throw new Error('save failed');
      }
      if (repo.gone) return false;
      repo.record = record;
      return true;
    },
    ...over,
  };
  return repo;
}

const goodAnswer = { overview: `Demo project. ${PHRASES.answer}`, files: [{ path: 'app/main.py', why: 'Starts the app.' }], tasks: [] };

interface Harness {
  service: OnboardingTourService;
  repo: MemoryRepo;
  logs: { obj: Record<string, unknown>; msg?: string }[];
  calls: StructuredRequest<unknown>[];
  once: { requests: number };
}

function harness(
  opts: {
    files?: Record<string, string>;
    complete?: (req: StructuredRequest<unknown>) => Promise<Partial<StructuredResult<unknown>>>;
    llmOnce?: OnboardingTourDeps['llmOnce'];
    graph?: IndexGraph;
    repo?: MemoryRepo;
    snaps?: OnboardingTourDeps['repoSnapshots'];
  } = {},
): Harness {
  const repo = opts.repo ?? memoryRepo();
  const calls: StructuredRequest<unknown>[] = [];
  const once = { requests: 0 };
  const provider = {
    id: 'openrouter',
    completeStructured: async (req: StructuredRequest<unknown>) => {
      calls.push(req);
      once.requests += 1;
      const res = await (opts.complete ?? (async () => ({ data: goodAnswer, tokensIn: 100, tokensOut: 50, costUsd: 0.002 })))(req);
      return { model: req.model, raw: '', attempts: 1, ...res } as StructuredResult<unknown>;
    },
  } as unknown as LLMProvider;
  const logs: Harness['logs'] = [];
  const deps: OnboardingTourDeps = {
    onboardingTours: repo,
    repoSnapshots: opts.snaps ?? snapshots(opts.files ?? PY_FILES),
    featureModels: { featureModelOverride: async () => undefined },
    repoIntel: { getIndexGraph: async () => opts.graph ?? { ranks: [], edges: [], routes: [], declaring: [] } },
    llmOnce: opts.llmOnce ?? (async () => ({ provider, requests: () => once.requests })),
  };
  const service = new OnboardingTourService(deps, { info: (obj, msg) => void logs.push({ obj: obj as Record<string, unknown>, msg }) });
  return { service, repo, logs, calls, once };
}

/** Waits (real timers) until the generation of the repository has ended. */
async function settled(h: Harness): Promise<void> {
  for (let i = 0; i < 500; i++) {
    if (!(await h.service.state(WS, REPO)).generating) return;
    await new Promise((r) => setTimeout(r, 2));
  }
  throw new Error('the generation did not end');
}

async function generate(h: Harness): Promise<void> {
  await h.service.start(WS, REPO);
  await settled(h);
}

afterEach(() => vi.useRealTimers());

describe('a full tour', () => {
  it('sends one request, stores the tour, writes one log line equal to last_generation (AC-13, AC-44, AC-46)', async () => {
    const h = harness();
    await generate(h);
    expect(h.calls).toHaveLength(1);
    expect(h.calls[0]!.maxRetries).toBe(0);
    const state = await h.service.state(WS, REPO);
    expect(state.tour?.kind).toBe('full');
    expect(state.tour?.commit).toBe(COMMIT);
    expect(state.tour?.basis).toBe('file_names');
    expect(state.tour?.architecture.overview).toContain(PHRASES.answer);
    expect(state.last_failure).toBeNull();
    expect(state.repo_state).toBe('ready');
    expect(state.outdated).toBe(false);
    expect(h.logs).toHaveLength(1);
    expect(h.logs[0]!.msg).toBe('onboarding tour: generated');
    const line = h.logs[0]!.obj;
    expect(line).toMatchObject({
      repoId: REPO,
      outcome: 'full',
      reason: null,
      modelRequests: 1,
      provider: 'openrouter',
      model: 'deepseek/deepseek-v4-flash',
      tokensIn: 100,
      tokensOut: 50,
      costUsd: 0.002,
    });
    expect(typeof line.durationMs).toBe('number');
    expect(state.last_generation).toEqual({ at: line.at, model_requests: 1, tokens_in: 100, tokens_out: 50, cost_usd: 0.002 });
  });

  it('puts README, TODO line and env names in the request but nothing of them, the env value, the answer or an error in a log (NFR-4, AC-28)', async () => {
    const h = harness({
      complete: async () => {
        throw new Error(PHRASES.error);
      },
    });
    await generate(h);
    const sent = JSON.stringify(h.calls[0]!.messages);
    expect(sent).toContain(PHRASES.readme);
    expect(sent).toContain(PHRASES.todo);
    expect(sent).not.toContain(PHRASES.env);
    const logged = JSON.stringify(h.logs);
    for (const phrase of Object.values(PHRASES)) expect(logged).not.toContain(phrase);
    const tour = JSON.stringify((await h.service.state(WS, REPO)).tour);
    expect(tour).not.toContain(PHRASES.env);
    expect(tour).not.toContain(PHRASES.error);
  });

  it('a valid answer needs no request for a second press while running: two starts, one request, one line (AC-10)', async () => {
    const h = harness();
    await Promise.all([h.service.start(WS, REPO), h.service.start(WS, REPO)]);
    expect((await h.service.state(WS, REPO)).generating).toBe(true);
    await settled(h);
    expect(h.calls).toHaveLength(1);
    expect(h.logs).toHaveLength(1);
  });
});

describe('skeletons (AC-33, AC-41, AC-44)', () => {
  it('no_key: no request', async () => {
    const h = harness({
      llmOnce: async () => {
        throw new ConfigError('OPENROUTER_API_KEY is not configured');
      },
    });
    await generate(h);
    const state = await h.service.state(WS, REPO);
    expect(state.tour).toMatchObject({ kind: 'skeleton', skeleton_reason: 'no_key' });
    expect(state.tour?.critical_paths.length).toBeGreaterThan(0);
    expect(state.last_generation).toMatchObject({ model_requests: 0, tokens_in: null, tokens_out: null, cost_usd: null });
    expect(h.logs[0]!.obj).toMatchObject({ outcome: 'skeleton', reason: 'no_key', modelRequests: 0 });
  });

  it('no_index for JavaScript/TypeScript without an import link: no request', async () => {
    const h = harness({ files: { 'src/a.ts': 'export const a = 1;\n', 'package.json': '{}' } });
    await generate(h);
    expect(h.calls).toHaveLength(0);
    expect((await h.service.state(WS, REPO)).tour).toMatchObject({ kind: 'skeleton', skeleton_reason: 'no_index', basis: 'none' });
    expect(h.logs[0]!.obj).toMatchObject({ outcome: 'skeleton', reason: 'no_index', modelRequests: 0 });
  });

  it('a JavaScript/TypeScript repository with import links gets a request whatever the index status (AC-31)', async () => {
    const h = harness({
      files: { 'src/a.ts': 'import "./b";\n', 'src/b.ts': 'export {};\n', 'package.json': '{}' },
      graph: { ranks: [{ path: 'src/a.ts', pagerank: 0.1 }, { path: 'src/b.ts', pagerank: 0.2 }], edges: [{ from: 'src/a.ts', to: 'src/b.ts' }], routes: [], declaring: [] },
    });
    await generate(h);
    expect(h.calls).toHaveLength(1);
    expect((await h.service.state(WS, REPO)).tour).toMatchObject({ kind: 'full', basis: 'import_graph' });
  });

  it('timeout: one request, tokens null', async () => {
    const h = harness({
      complete: async () => {
        const err = new Error('deadline');
        err.name = 'TimeoutError';
        throw err;
      },
    });
    await generate(h);
    expect(h.logs[0]!.obj).toMatchObject({ outcome: 'skeleton', reason: 'timeout', modelRequests: 1, tokensIn: null, tokensOut: null, costUsd: null });
  });

  it('model_error: any other error of the call', async () => {
    const h = harness({
      complete: async () => {
        throw Object.assign(new Error(PHRASES.error), { status: 429 });
      },
    });
    await generate(h);
    expect(h.calls).toHaveLength(1);
    expect(h.logs[0]!.obj).toMatchObject({ outcome: 'skeleton', reason: 'model_error', modelRequests: 1 });
  });

  it('invalid_output: with reported usage the numbers are kept, without it they are null', async () => {
    const withUsage = harness({
      complete: async () => {
        throw markUnusableAnswer(new Error('no json'), { tokensIn: 70, tokensOut: 9, costUsd: 0.001 });
      },
    });
    await generate(withUsage);
    expect(withUsage.logs[0]!.obj).toMatchObject({ reason: 'invalid_output', modelRequests: 1, tokensIn: 70, tokensOut: 9, costUsd: 0.001 });
    expect((await withUsage.service.state(WS, REPO)).last_generation).toMatchObject({ tokens_in: 70, tokens_out: 9, cost_usd: 0.001 });

    const none = harness({
      complete: async () => {
        throw markUnusableAnswer(new Error('no json'), { tokensIn: 0, tokensOut: 0, costUsd: null });
      },
    });
    await generate(none);
    expect(none.logs[0]!.obj).toMatchObject({ reason: 'invalid_output', tokensIn: null, tokensOut: null, costUsd: null });
  });

  it('usage 0/0 of a full answer is "reported none"', async () => {
    const h = harness({ complete: async () => ({ data: goodAnswer, tokensIn: 0, tokensOut: 0, costUsd: 0 }) });
    await generate(h);
    expect(h.logs[0]!.obj).toMatchObject({ outcome: 'full', tokensIn: null, tokensOut: null, costUsd: null });
  });

  it('no answer within 90 seconds is a timeout', async () => {
    vi.useFakeTimers();
    const h = harness({ complete: () => new Promise(() => undefined) });
    await h.service.start(WS, REPO);
    await vi.advanceTimersByTimeAsync(95_000);
    expect(h.logs[0]!.obj).toMatchObject({ reason: 'timeout', modelRequests: 1 });
    expect((await h.service.state(WS, REPO)).generating).toBe(false);
  });
});

describe('what is stored (AC-13, AC-42, AC-45)', () => {
  it('a skeleton keeps a stored full tour and reports the failure; the next full one clears it', async () => {
    const h = harness();
    await generate(h);
    const full = h.repo.record!.tour;
    h.calls.length = 0;
    const failing = harness({
      repo: h.repo,
      complete: async () => {
        const err = new Error('t');
        err.name = 'TimeoutError';
        throw err;
      },
    });
    await generate(failing);
    expect(h.repo.record!.tour).toEqual(full);
    expect(h.repo.record!.last_failure).toMatchObject({ reason: 'timeout' });
    expect(h.repo.record!.last_generation.at).toBe(failing.logs[0]!.obj.at);
    const again = harness({ repo: h.repo });
    await generate(again);
    expect(h.repo.record!.last_failure).toBeNull();
    expect(h.repo.record!.tour).not.toEqual(full);
  });

  it('an internal error before the request stores no tour, only the failure', async () => {
    const h = harness({ snaps: snapshots(PY_FILES, { listFiles: async () => { throw new Error(PHRASES.error); } }) });
    await generate(h);
    expect(h.calls).toHaveLength(0);
    expect(h.repo.record).toMatchObject({ tour: null, last_failure: { reason: 'internal' }, last_generation: { model_requests: 0 } });
    expect(h.logs[0]!.obj).toMatchObject({ outcome: 'failed', reason: 'internal', modelRequests: 0 });
    expect(JSON.stringify(h.logs)).not.toContain(PHRASES.error);
  });

  it('a save that fails once after a full answer: the old tour, internal, the usage of the request, no second request', async () => {
    const first = harness();
    await generate(first);
    const old = first.repo.record!.tour;
    first.repo.failSaves = 1;
    const h = harness({ repo: first.repo });
    await generate(h);
    expect(h.calls).toHaveLength(1);
    expect(h.repo.record!.tour).toEqual(old);
    expect(h.repo.record!.last_failure).toMatchObject({ reason: 'internal' });
    expect(h.repo.record!.last_generation).toMatchObject({ model_requests: 1, tokens_in: 100, tokens_out: 50 });
    expect(h.logs[0]!.obj).toMatchObject({ outcome: 'failed', reason: 'internal', modelRequests: 1, tokensIn: 100 });
  });

  it('both saves failing still writes the log line', async () => {
    const repo = memoryRepo({ failSaves: 2 });
    const h = harness({ repo });
    await generate(h);
    expect(h.logs).toHaveLength(1);
    expect(h.logs[0]!.obj).toMatchObject({ outcome: 'failed', reason: 'internal', modelRequests: 1 });
  });

  it('EC-8: a repository deleted during the generation stores nothing and logs failed / internal', async () => {
    const repo = memoryRepo({ gone: true });
    const h = harness({ repo });
    await generate(h);
    expect(repo.record).toBeNull();
    expect(h.logs[0]!.obj).toMatchObject({ outcome: 'failed', reason: 'internal' });
  });

  it('facts that hang end as internal after 30 s; no request even when they arrive later', async () => {
    vi.useFakeTimers();
    let release: (v: SnapshotFile[]) => void = () => undefined;
    const late = new Promise<SnapshotFile[]>((resolve) => {
      release = resolve;
    });
    const h = harness({ snaps: snapshots(PY_FILES, { listFiles: () => late }) });
    await h.service.start(WS, REPO);
    await vi.advanceTimersByTimeAsync(29_000);
    expect((await h.service.state(WS, REPO)).generating).toBe(true);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(h.logs[0]!.obj).toMatchObject({ outcome: 'failed', reason: 'internal', modelRequests: 0 });
    release([{ path: 'a.py', size: 1, oid: 'x' }]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(h.calls).toHaveLength(0);
    expect(h.logs).toHaveLength(1);
  });
});

describe('start and state (AC-15 to AC-17, AC-43)', () => {
  it('404 for an unknown repository, in start and in state', async () => {
    const h = harness();
    await expect(h.service.start(WS, 'other')).rejects.toMatchObject({ statusCode: 404 });
    await expect(h.service.state(WS, 'other')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('no clone: 409 repo_not_cloned without a request, state cloning or clone_failed', async () => {
    for (const [clonePath, headCommit, job, expected] of [
      [null, COMMIT, true, 'cloning'],
      [null, COMMIT, false, 'clone_failed'],
      [CLONE, null, false, 'clone_failed'],
    ] as const) {
      const repo = memoryRepo({ clonePath, cloneJob: job });
      const h = harness({ repo, snaps: snapshots(PY_FILES, { headCommit: async () => headCommit }) });
      await expect(h.service.start(WS, REPO)).rejects.toMatchObject({ statusCode: 409, code: 'repo_not_cloned' });
      expect(h.calls).toHaveLength(0);
      expect((await h.service.state(WS, REPO)).repo_state).toBe(expected);
    }
  });

  it('outdated when the clone moved; false without a tour or without a clone (A-8)', async () => {
    const h = harness();
    expect((await h.service.state(WS, REPO)).outdated).toBe(false);
    await generate(h);
    const moved = harness({ repo: h.repo, snaps: snapshots(PY_FILES, { headCommit: async () => 'newer' }) });
    expect((await moved.service.state(WS, REPO)).outdated).toBe(true);
    const none = harness({ repo: h.repo, snaps: snapshots(PY_FILES, { headCommit: async () => null }) });
    expect((await none.service.state(WS, REPO)).outdated).toBe(false);
  });

  it('a generation that ends while the state is read: never "not generating" without its tour', async () => {
    let release: () => void = () => undefined;
    const answered = new Promise<void>((resolve) => (release = resolve));
    const h = harness({
      complete: async () => {
        await answered;
        return { data: goodAnswer, tokensIn: 1, tokensOut: 1, costUsd: null };
      },
    });
    await h.service.start(WS, REPO);
    await vi.waitFor(() => expect(h.calls).toHaveLength(1));
    const read = h.repo.read;
    h.repo.read = async (id) => {
      h.repo.read = read; // only the read of the state: the generation reads the record too
      const before = await read(id); // the row as it was, the answer of the database arrives after the end
      release();
      await vi.waitFor(() => expect(h.logs).toHaveLength(1));
      return before;
    };
    expect(await h.service.state(WS, REPO)).toMatchObject({ generating: true, tour: null });

    const state = await h.service.state(WS, REPO);
    expect(state.generating).toBe(false);
    expect(state.tour?.kind).toBe('full');
  });

  it('after a restart nothing is generating, with the earlier tour (AC-14)', async () => {
    const h = harness({ complete: () => new Promise(() => undefined) });
    await h.service.start(WS, REPO);
    expect((await h.service.state(WS, REPO)).generating).toBe(true);
    const restarted = harness({ repo: h.repo });
    expect((await restarted.service.state(WS, REPO)).generating).toBe(false);
  });

  it('EC-9: no clone but a tour from before: the tour stays, the state is cloning, Regenerate is refused', async () => {
    const h = harness();
    await generate(h);
    h.repo.clonePath = null;
    h.repo.cloneJob = true;
    const state = await h.service.state(WS, REPO);
    expect(state.repo_state).toBe('cloning');
    expect(state.tour?.kind).toBe('full');
    await expect(h.service.start(WS, REPO)).rejects.toMatchObject({ statusCode: 409, code: 'repo_not_cloned' });
  });
});

/** Spec gaps found by comparing the tests with the criteria. */
const timeoutError = (): Error => Object.assign(new Error('deadline'), { name: 'TimeoutError' });

describe('spec gaps: facts of the whole tree (AC-19, AC-20, AC-21)', () => {
  it('AC-19: 5,001 source files in a/ with docker-compose.yml and package.json at the root: stack, services and commands are there', async () => {
    const files: Record<string, string> = {
      'package.json': '{"scripts":{"dev":"x"},"dependencies":{"fastify":"1"}}',
      'docker-compose.yml': 'services:\n  redis:\n    image: redis:7\n',
    };
    const names = Array.from({ length: 5001 }, (_, i) => `a/f${i}.ts`);
    for (const n of names) files[n] = 'export {};\n';
    const h = harness({
      files,
      graph: {
        ranks: names.slice(0, 5000).map((path) => ({ path, pagerank: 0.001 })),
        edges: [{ from: 'a/f0.ts', to: 'a/f1.ts' }],
        routes: [],
        declaring: [],
      },
    });
    await generate(h);
    const tour = (await h.service.state(WS, REPO)).tour!;
    expect(tour.run_steps.map((s) => s.command)).toEqual(['npm install', 'docker compose up -d redis', 'npm run dev']);
    expect(tour.architecture.stack).toEqual(expect.arrayContaining(['Fastify', 'redis']));
    expect(tour.architecture.nodes).toContainEqual(expect.objectContaining({ label: 'redis', kind: 'service' }));
    expect([tour.files_indexed, tour.files_total, tour.tree_files]).toEqual([5000, 5001, 5003]);
  });

  it('AC-20: an index that still names a deleted file: the file is in no card and not in the request', async () => {
    const h = harness({
      files: { 'README.md': '# T\n', 'src/a.ts': 'export {};\n', 'src/b.ts': 'export {};\n', 'package.json': '{}' },
      graph: {
        ranks: [{ path: 'src/a.ts', pagerank: 0.1 }, { path: 'src/b.ts', pagerank: 0.2 }, { path: 'src/deleted.ts', pagerank: 0.9 }],
        edges: [{ from: 'src/a.ts', to: 'src/b.ts' }, { from: 'src/deleted.ts', to: 'src/b.ts' }],
        routes: [{ path: 'src/deleted.ts', count: 5 }],
        declaring: ['src/deleted.ts'],
      },
    });
    await generate(h);
    expect(JSON.stringify((await h.service.state(WS, REPO)).tour)).not.toContain('deleted');
    expect(JSON.stringify(h.calls[0]!.messages)).not.toContain('deleted');
  });
});

describe('spec gaps: what is in the request (AC-35, NFR-2, EC-3, EC-4)', () => {
  it('AC-35: only the TODO lines of the chosen tasks go to the model, no other line of a source file', async () => {
    const files: Record<string, string> = { 'README.md': '# T\n', 'pyproject.toml': '[project]\n' };
    for (const n of ['a', 'b', 'c', 'd']) files[`${n}.py`] = `CODE_LINE_${n} = 1\n# TODO: TODO_${n}\n`;
    const h = harness({ files });
    await generate(h);
    const sent = JSON.stringify(h.calls[0]!.messages);
    expect(sent).toContain('TODO_a');
    expect(sent).toContain('TODO_c');
    expect(sent).not.toContain('TODO_d');
    expect(sent).not.toContain('CODE_LINE_');
  });

  it('NFR-2, AC-35: a README of 250,000 characters gives the first 8,000 and the whole request stays within 48,000', async () => {
    const h = harness({ files: { ...PY_FILES, 'README.md': 'R'.repeat(250_000) } });
    await generate(h);
    const messages = h.calls[0]!.messages as { content: string }[];
    const user = messages.map((m) => m.content).join('\n');
    expect(user).toContain('R'.repeat(8000));
    expect(user).not.toContain('R'.repeat(8001));
    expect(messages.reduce((n, m) => n + m.content.length, 0)).toBeLessThanOrEqual(48_000);
  });

  it('EC-3: only documents, no known source file: no main language, one model request', async () => {
    const h = harness({ files: { 'README.md': '# Notes\n', 'notes.txt': 'x\n' } });
    await generate(h);
    expect(h.calls).toHaveLength(1);
    expect((await h.service.state(WS, REPO)).tour).toMatchObject({ kind: 'full', main_language: null, basis: 'file_names' });
  });

  it('EC-4: no root README: the model gets only facts and the reading path starts with the manifest', async () => {
    const { 'README.md': _readme, ...noReadme } = PY_FILES;
    const h = harness({ files: noReadme });
    await generate(h);
    expect(JSON.stringify(h.calls[0]!.messages)).not.toContain('source=\\"readme\\"');
    const tour = (await h.service.state(WS, REPO)).tour!;
    expect(tour.reading_path[0]!.path).toBe('pyproject.toml');
    expect(tour.readme_path).toBeNull();
  });
});

describe('spec gaps: the log and last_generation (AC-42, AC-44, AC-45, AC-46, EC-22, EC-23, NFR-4)', () => {
  it('EC-22: tokens reported, the price unknown: the cost is null in the log and on the page, never 0', async () => {
    const h = harness({ complete: async () => ({ data: goodAnswer, tokensIn: 100, tokensOut: 50, costUsd: null }) });
    await generate(h);
    expect(h.logs[0]!.obj).toMatchObject({ tokensIn: 100, tokensOut: 50, costUsd: null });
    expect((await h.service.state(WS, REPO)).last_generation).toEqual({ at: h.logs[0]!.obj.at, model_requests: 1, tokens_in: 100, tokens_out: 50, cost_usd: null });
  });

  it('AC-46, AC-45, EC-23: a full tour, then a timeout: last_generation is the failed one, equal to its log line; last_failure has reason and time; the tour is the old one', async () => {
    const h = harness();
    await generate(h);
    const full = (await h.service.state(WS, REPO)).tour;
    expect((await h.service.state(WS, REPO)).last_generation).toEqual({ at: h.logs[0]!.obj.at, model_requests: 1, tokens_in: 100, tokens_out: 50, cost_usd: 0.002 });
    const failing = harness({ repo: h.repo, complete: async () => { throw timeoutError(); } });
    await generate(failing);
    const state = await failing.service.state(WS, REPO);
    const line = failing.logs[0]!.obj;
    expect(state.last_generation).toEqual({ at: line.at, model_requests: 1, tokens_in: null, tokens_out: null, cost_usd: null });
    expect(state.last_failure).toEqual({ reason: 'timeout', at: line.at });
    expect(state.tour).toEqual(full);
  });

  it('AC-42: an internal error before the request keeps a stored full tour unchanged', async () => {
    const h = harness();
    await generate(h);
    const full = (await h.service.state(WS, REPO)).tour;
    const broken = harness({ repo: h.repo, snaps: snapshots(PY_FILES, { listFiles: async () => { throw new Error('disk'); } }) });
    await generate(broken);
    const state = await broken.service.state(WS, REPO);
    expect(state.tour).toEqual(full);
    expect(state.last_failure).toMatchObject({ reason: 'internal' });
    expect(broken.calls).toHaveLength(0);
  });

  it('NFR-4: a successful generation and an unusable answer leave no text of the repository or the model in the log', async () => {
    const ok = harness();
    await generate(ok);
    const bad = harness({
      complete: async () => {
        throw markUnusableAnswer(new Error(PHRASES.error), { tokensIn: 10, tokensOut: 5, costUsd: 0.1 });
      },
    });
    await generate(bad);
    for (const h of [ok, bad]) {
      const logged = JSON.stringify(h.logs);
      for (const phrase of Object.values(PHRASES)) expect(logged).not.toContain(phrase);
    }
    expect(bad.logs[0]!.obj).toMatchObject({ reason: 'invalid_output', tokensIn: 10, tokensOut: 5, costUsd: 0.1 });
  });
});
