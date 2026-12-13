import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { count } from 'drizzle-orm';
import type { GitHubClient } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockEmbedder, MockGitClient, MockSecretsProvider } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

/** A client that fails on any call: the lookup must never reach GitHub. */
function throwingGithub(): GitHubClient {
  return new Proxy({} as GitHubClient, {
    get(_target, prop) {
      if (prop === 'then') return undefined;
      return () => {
        throw new Error(`github.${String(prop)} must not be called by GET /repos/:id/pulls/:number`);
      };
    },
  });
}

let repoSeq = 0;
async function addRepoWithPr(db: PgFixture['handle']['db'], workspaceId: string, number: number) {
  const name = `lookup-${repoSeq++}`;
  const [repo] = await db
    .insert(t.repos)
    .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
    .returning();
  const [pr] = await db
    .insert(t.pullRequests)
    .values({
      workspaceId,
      repoId: repo!.id,
      number,
      title: 'Lookup',
      author: 'marisa.koch',
      branch: 'feat/x',
      base: 'main',
      headSha: 'head1',
      status: 'needs_review',
    })
    .returning();
  return { repo: repo!, pr: pr! };
}

d('GET /repos/:id/pulls/:number (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  async function makeApp() {
    return buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        secrets: new MockSecretsProvider(),
        github: throwingGithub(),
        git: new MockGitClient({ diff: '' }),
        embedder: new MockEmbedder(),
      },
    });
  }

  async function pullCount(): Promise<number> {
    const [row] = await pg.handle.db.select({ n: count() }).from(t.pullRequests);
    return row!.n;
  }

  it('finds a stored PR by number, without GitHub and without writing', async () => {
    const app = await makeApp();
    const { repo, pr } = await addRepoWithPr(pg.handle.db, workspaceId, 31);
    const before = await pullCount();

    const res = await app.inject({ method: 'GET', url: `/repos/${repo.id}/pulls/31` });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ id: pr.id, number: 31 });
    expect(await pullCount()).toBe(before);
    await app.close();
  });

  it('answers 404 for a number that is not stored', async () => {
    const app = await makeApp();
    const { repo } = await addRepoWithPr(pg.handle.db, workspaceId, 32);

    const res = await app.inject({ method: 'GET', url: `/repos/${repo.id}/pulls/999` });

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('not_found');
    await app.close();
  });

  it('answers 404 for a PR of another repo and for a PR of another workspace', async () => {
    const app = await makeApp();
    const mine = await addRepoWithPr(pg.handle.db, workspaceId, 33);
    const theirs = await addRepoWithPr(pg.handle.db, workspaceId, 34);
    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: 'other' }).returning();
    const foreign = await addRepoWithPr(pg.handle.db, other!.id, 35);

    expect((await app.inject({ method: 'GET', url: `/repos/${mine.repo.id}/pulls/34` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/repos/${theirs.repo.id}/pulls/33` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/repos/${foreign.repo.id}/pulls/35` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/repos/${randomUUID()}/pulls/1` })).statusCode).toBe(404);
    await app.close();
  });

  it('validates the parameters: number 0 or not a number -> 422', async () => {
    const app = await makeApp();
    const { repo } = await addRepoWithPr(pg.handle.db, workspaceId, 36);

    expect((await app.inject({ method: 'GET', url: `/repos/${repo.id}/pulls/0` })).statusCode).toBe(422);
    expect((await app.inject({ method: 'GET', url: `/repos/${repo.id}/pulls/abc` })).statusCode).toBe(422);
    expect((await app.inject({ method: 'GET', url: '/repos/not-a-uuid/pulls/1' })).statusCode).toBe(422);
    await app.close();
  });
});
