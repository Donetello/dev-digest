import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { OnboardingTourStarted, OnboardingTourState, type GitHubClient } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockEmbedder, MockGitClient, MockSecretsProvider } from '../src/adapters/mocks.js';
import { GitRepoSnapshotReader } from '../src/adapters/git/snapshot.js';
import { RepoIntelRepository } from '../src/modules/repo-intel/repository.js';
import * as t from '../src/db/schema.js';

/**
 * The onboarding tour on real Postgres, a temporary git clone and a counting model transport:
 * AC-9, AC-10, AC-14 to AC-18, AC-25, AC-34, AC-43, AC-46, NFR-1.
 */

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

/** A GitHub client that fails on any call: opening and generating must not reach GitHub (NFR-1). */
function throwing<T extends object>(what: string): T {
  return new Proxy({} as T, {
    get(_target, prop) {
      if (prop === 'then') return undefined;
      return () => {
        throw new Error(`${what}.${String(prop)} must not be called`);
      };
    },
  });
}

/** A git client that records its clones and hands out a prepared path. */
class RecordingGit extends MockGitClient {
  constructor(private clonePath: string) {
    super({ diff: '' });
  }
  override async clone(repo: Parameters<MockGitClient['clone']>[0], url: string): Promise<{ path: string }> {
    await super.clone(repo, url);
    return { path: this.clonePath };
  }
}

const git = (cwd: string, args: string[]) =>
  execFileSync('git', args, { cwd, stdio: 'pipe', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } })
    .toString()
    .trim();

async function makeClone(root: string, name: string, files: Record<string, string>): Promise<string> {
  const dir = join(root, name);
  await mkdir(dir, { recursive: true });
  git(dir, ['init', '-q', '-b', 'main']);
  git(dir, ['config', 'user.email', 't@example.com']);
  git(dir, ['config', 'user.name', 't']);
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), text);
  }
  git(dir, ['add', '.']);
  git(dir, ['commit', '-q', '-m', 'init']);
  return dir;
}

const JS_FILES = {
  'README.md': '# Shop\nA small shop API.\n',
  'package.json': JSON.stringify({ name: 'shop', scripts: { dev: 'tsx src/server.ts' }, dependencies: { fastify: '1' } }),
  'pnpm-lock.yaml': 'lockfileVersion: 9\n',
  'src/server.ts': "import { db } from './db';\nexport const s = db;\n// TODO: add graceful shutdown\n",
  'src/db.ts': 'export const db = 1;\n',
};

const PY_FILES = {
  'README.md': '# Tool\n',
  'pyproject.toml': '[project]\nname = "tool"\n',
  'app/main.py': 'def main():\n    pass\n',
};

const ANSWER = {
  overview: 'A small shop API started from `src/server.ts` that uses `src/db.ts`.',
  files: [{ path: 'src/server.ts', why: 'Starts the HTTP server.' }],
  tasks: [],
};

/** The body of an OpenRouter chat completion. */
const completion = (content: unknown) =>
  new Response(
    JSON.stringify({
      id: 'gen-1',
      object: 'chat.completion',
      created: 1,
      model: 'deepseek/deepseek-v4-flash',
      choices: [{ index: 0, message: { role: 'assistant', content: JSON.stringify(content) }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 1200, completion_tokens: 300, cost: 0.0012 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );

d('onboarding tour routes (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let work: string;
  let jsClone: string;
  let pyClone: string;
  let fetches = 0;
  let behavior: () => Promise<Response> = async () => completion(ANSWER);

  const llmFetch = (async () => {
    fetches += 1;
    return behavior();
  }) as unknown as typeof fetch;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    work = await mkdtemp(join(tmpdir(), 'dd-tour-'));
    jsClone = await makeClone(work, 'js', JS_FILES);
    pyClone = await makeClone(work, 'py', PY_FILES);
  });
  afterAll(async () => {
    await pg?.stop();
    if (work) await rm(work, { recursive: true, force: true });
  });

  const makeApp = (clonePath: string) =>
    buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        secrets: new MockSecretsProvider({ OPENROUTER_API_KEY: 'sk-test' }),
        github: throwing<GitHubClient>('github'),
        git: new RecordingGit(clonePath),
        embedder: new MockEmbedder(),
        repoSnapshots: new GitRepoSnapshotReader(),
        llmFetch,
      },
    });

  let seq = 0;
  async function addRepo(clonePath: string | null) {
    const name = `tour-${seq++}`;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}`, clonePath })
      .returning();
    return repo!;
  }

  async function seedJsIndex(repoId: string) {
    const intel = new RepoIntelRepository(pg.handle.db);
    await intel.replaceEdges(repoId, [{ fromFile: 'src/server.ts', toFile: 'src/db.ts' }]);
    await intel.replaceFileRank(
      repoId,
      ['src/server.ts', 'src/db.ts'].map((filePath, i) => ({ filePath, pagerank: 0.1 + i / 10, hotness: 0, rank: 1 + i, percentile: 50 })),
    );
    await intel.replaceFileFacts(repoId, [{ filePath: 'src/server.ts', endpoints: ['GET /items'], crons: [] }]);
  }

  async function stateOf(app: Awaited<ReturnType<typeof makeApp>>, repoId: string) {
    const res = await app.inject({ method: 'GET', url: `/repos/${repoId}/onboarding-tour` });
    expect(res.statusCode).toBe(200);
    return OnboardingTourState.parse(res.json());
  }

  async function untilIdle(app: Awaited<ReturnType<typeof makeApp>>, repoId: string) {
    for (let i = 0; i < 400; i++) {
      const s = await stateOf(app, repoId);
      if (!s.generating) return s;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('the generation did not end');
  }

  const post = (app: Awaited<ReturnType<typeof makeApp>>, repoId: string) =>
    app.inject({ method: 'POST', url: `/repos/${repoId}/onboarding-tour` });

  it('before a generation: no tour; generating makes one model request, no GitHub call; reading makes none; the stored ranks stay (AC-9, NFR-1, AC-25, AC-46)', async () => {
    const app = await makeApp(jsClone);
    const repo = await addRepo(jsClone);
    await seedJsIndex(repo.id);
    const ranksBefore = await pg.handle.db.select().from(t.fileRank).where(eq(t.fileRank.repoId, repo.id));
    fetches = 0;
    behavior = async () => completion(ANSWER);

    const before = await stateOf(app, repo.id);
    expect(before).toMatchObject({ repo_state: 'ready', generating: false, outdated: false, tour: null, last_generation: null, last_failure: null });
    await stateOf(app, repo.id);
    expect(fetches).toBe(0);

    const res = await post(app, repo.id);
    expect(res.statusCode).toBe(202);
    expect(OnboardingTourStarted.parse(res.json())).toEqual({ status: 'generating' });
    const after = await untilIdle(app, repo.id);
    expect(fetches).toBe(1);
    expect(after.tour).toMatchObject({ kind: 'full', basis: 'import_graph', main_language: 'JavaScript/TypeScript' });
    expect(after.tour!.architecture.linked_paths).toEqual(['src/server.ts', 'src/db.ts']);
    expect(after.tour!.critical_paths[0]).toEqual({ path: 'src/server.ts', why: 'Starts the HTTP server.' });
    expect(after.tour!.run_steps.map((s) => s.command)).toEqual(['pnpm install', 'pnpm dev']);
    expect(after.last_generation).toMatchObject({ model_requests: 1, tokens_in: 1200, tokens_out: 300, cost_usd: 0.0012 });
    expect(after.outdated).toBe(false);

    await stateOf(app, repo.id);
    await stateOf(app, repo.id);
    expect(fetches).toBe(1);

    const ranksAfter = await pg.handle.db.select().from(t.fileRank).where(eq(t.fileRank.repoId, repo.id));
    expect(ranksAfter).toEqual(ranksBefore);
    await app.close();
  });

  it('a "partial" index with ten import links: the request is sent and the tour is full (AC-31)', async () => {
    const names = Array.from({ length: 10 }, (_, i) => `src/part${i}.ts`);
    const clone = await makeClone(work, 'js-partial', {
      ...JS_FILES,
      ...Object.fromEntries(names.map((name, i) => [name, `export const p${i} = ${i};\n`])),
    });
    const app = await makeApp(clone);
    const repo = await addRepo(clone);
    const intel = new RepoIntelRepository(pg.handle.db);
    await intel.replaceEdges(repo.id, names.map((toFile) => ({ fromFile: 'src/server.ts', toFile })));
    await intel.replaceFileRank(
      repo.id,
      ['src/server.ts', ...names].map((filePath, i) => ({ filePath, pagerank: 0.2 - i / 100, hotness: 0, rank: 0.2 - i / 100, percentile: 50 })),
    );
    await pg.handle.db.insert(t.repoIndexState).values({ repoId: repo.id, lastIndexedSha: 'abc', indexerVersion: 2, status: 'partial', filesIndexed: 11 });
    fetches = 0;
    behavior = async () => completion(ANSWER);

    expect((await post(app, repo.id)).statusCode).toBe(202);
    const done = await untilIdle(app, repo.id);
    expect(fetches).toBe(1);
    expect(done.last_failure).toBeNull();
    expect(done.tour).toMatchObject({ kind: 'full', skeleton_reason: null, basis: 'import_graph' });
    await app.close();
  });

  it('two presses at once give two 202 and one model request (AC-10)', async () => {
    const app = await makeApp(pyClone);
    const repo = await addRepo(pyClone);
    fetches = 0;
    behavior = async () => completion({ ...ANSWER, overview: 'A tool.' });
    const [a, b] = await Promise.all([post(app, repo.id), post(app, repo.id)]);
    expect([a.statusCode, b.statusCode]).toEqual([202, 202]);
    const done = await untilIdle(app, repo.id);
    expect(fetches).toBe(1);
    expect(done.tour).toMatchObject({ kind: 'full', basis: 'file_names', main_language: 'Python' });
    await app.close();
  });

  it('a 429 of the provider is one request and a skeleton model_error (AC-34)', async () => {
    const app = await makeApp(pyClone);
    const repo = await addRepo(pyClone);
    fetches = 0;
    behavior = async () => new Response('{"error":{"message":"slow down"}}', { status: 429, headers: { 'content-type': 'application/json' } });
    await post(app, repo.id);
    const done = await untilIdle(app, repo.id);
    expect(fetches).toBe(1);
    expect(done.tour).toMatchObject({ kind: 'skeleton', skeleton_reason: 'model_error' });
    expect(done.last_generation).toMatchObject({ model_requests: 1 });
    await app.close();
  });

  it('a clone that moved after the tour makes it outdated (AC-43)', async () => {
    const app = await makeApp(pyClone);
    const dir = await makeClone(work, 'moving', PY_FILES);
    const repo = await addRepo(dir);
    behavior = async () => completion({ ...ANSWER, overview: 'A tool.' });
    await post(app, repo.id);
    expect((await untilIdle(app, repo.id)).outdated).toBe(false);
    await writeFile(join(dir, 'app', 'second.py'), 'x = 1\n');
    git(dir, ['add', '.']);
    git(dir, ['commit', '-q', '-m', 'second']);
    expect((await stateOf(app, repo.id)).outdated).toBe(true);
    await post(app, repo.id);
    expect((await untilIdle(app, repo.id)).outdated).toBe(false);
    await app.close();
  });

  it('a restart during a generation: generating false, the earlier tour and last_generation (AC-14)', async () => {
    const first = await makeApp(pyClone);
    const repo = await addRepo(pyClone);
    behavior = async () => completion({ ...ANSWER, overview: 'A tool.' });
    await post(first, repo.id);
    const full = await untilIdle(first, repo.id);

    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    behavior = async () => {
      await gate;
      return new Response('{}', { status: 500, headers: { 'content-type': 'application/json' } });
    };
    await post(first, repo.id);
    expect((await stateOf(first, repo.id)).generating).toBe(true);

    const second = await makeApp(pyClone);
    const restarted = await stateOf(second, repo.id);
    expect(restarted.generating).toBe(false);
    expect(restarted.tour).toEqual(full.tour);
    expect(restarted.last_generation).toEqual(full.last_generation);

    release();
    const ended = await untilIdle(first, repo.id);
    expect(ended.tour).toEqual(full.tour);
    expect(ended.last_failure).toMatchObject({ reason: 'model_error' });
    await first.close();
    await second.close();
  });

  it('no clone: 409 repo_not_cloned with no model request, state cloning / clone_failed (AC-15, AC-16, AC-17)', async () => {
    const app = await makeApp(pyClone);
    const repo = await addRepo(null);
    fetches = 0;
    expect((await stateOf(app, repo.id)).repo_state).toBe('clone_failed');
    await pg.handle.db.insert(t.jobs).values({
      workspaceId,
      kind: 'clone',
      payload: { repoId: repo.id, owner: repo.owner, name: repo.name },
      status: 'queued',
    });
    expect((await stateOf(app, repo.id)).repo_state).toBe('cloning');
    for (const _ of [1, 2]) {
      const res = await post(app, repo.id);
      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({ error: { code: 'repo_not_cloned' } });
    }
    expect(fetches).toBe(0);
    await app.close();
  });

  it('a clone folder removed from the disk is clone_failed (AC-16)', async () => {
    const app = await makeApp(pyClone);
    const repo = await addRepo(join(work, 'does-not-exist'));
    expect((await stateOf(app, repo.id)).repo_state).toBe('clone_failed');
    await app.close();
  });

  it('after a failed clone job, "Clone again" becomes cloning and then ready (AC-18)', async () => {
    const recording = new RecordingGit(pyClone);
    const app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        secrets: new MockSecretsProvider({ OPENROUTER_API_KEY: 'sk-test' }),
        github: throwing<GitHubClient>('github'),
        git: recording,
        embedder: new MockEmbedder(),
        repoSnapshots: new GitRepoSnapshotReader(),
        llmFetch,
      },
    });
    const repo = await addRepo(null);
    await pg.handle.db.insert(t.jobs).values({
      workspaceId,
      kind: 'clone',
      payload: { repoId: repo.id, owner: repo.owner, name: repo.name },
      status: 'failed',
      error: 'clone failed',
    });
    expect((await stateOf(app, repo.id)).repo_state).toBe('clone_failed');
    const res = await app.inject({ method: 'POST', url: `/repos/${repo.id}/refresh` });
    expect(res.statusCode).toBeLessThan(300);
    let state = await stateOf(app, repo.id);
    for (let i = 0; i < 200 && state.repo_state !== 'ready'; i++) {
      await new Promise((r) => setTimeout(r, 25));
      state = await stateOf(app, repo.id);
    }
    expect(state.repo_state).toBe('ready');
    expect(recording.cloned).toHaveLength(1);
    await app.close();
  });

  it('opening, generating and reloading make no git network operation and no GitHub call (NFR-1)', async () => {
    const app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        secrets: new MockSecretsProvider({ OPENROUTER_API_KEY: 'sk-test' }),
        github: throwing<GitHubClient>('github'),
        git: throwing<RecordingGit>('git'),
        embedder: new MockEmbedder(),
        repoSnapshots: new GitRepoSnapshotReader(),
        llmFetch,
      },
    });
    const repo = await addRepo(pyClone);
    fetches = 0;
    behavior = async () => completion({ ...ANSWER, overview: 'A tool.' });
    await stateOf(app, repo.id);
    await post(app, repo.id);
    const done = await untilIdle(app, repo.id);
    await stateOf(app, repo.id);
    // any call of the throwing git client would have ended the generation as an internal failure
    expect(done.tour).toMatchObject({ kind: 'full' });
    expect(done.last_failure).toBeNull();
    expect(fetches).toBe(1);
    await app.close();
  });

  it('404 for an unknown repository, for GET and POST', async () => {
    const app = await makeApp(pyClone);
    const id = randomUUID();
    expect((await app.inject({ method: 'GET', url: `/repos/${id}/onboarding-tour` })).statusCode).toBe(404);
    expect((await post(app, id)).statusCode).toBe(404);
    await app.close();
  });
});
