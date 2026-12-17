import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  AgentContext,
  ContextDocumentDetail,
  ContextDocumentList,
  SkillContext,
  type GitHubClient,
  type LLMProvider,
} from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockCommittedFileReader, MockEmbedder, MockGitClient, MockSecretsProvider } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

/** A client that fails on any call: these routes reach neither GitHub nor a model. */
function throwing<T extends object>(what: string): T {
  return new Proxy({} as T, {
    get(_target, prop) {
      if (prop === 'then') return undefined;
      return () => {
        throw new Error(`${what}.${String(prop)} must not be called by the project-context routes`);
      };
    },
  });
}

d('project-context routes (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let seq = 0;
  const reader = new MockCommittedFileReader({
    'specs/a.md': 'a'.repeat(400), // 100 tokens
    'specs/b.md': 'b'.repeat(800), // 200 tokens
    'docs/c.md': 'c'.repeat(200), // 50 tokens
    'docs/link.md': { state: 'unreadable' },
    'docs/big.md': 'x'.repeat(262_145),
    'README.md': 'outside the folders: never listed',
  });
  const git = new MockGitClient({});

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  function makeApp() {
    return buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        secrets: new MockSecretsProvider(),
        github: throwing<GitHubClient>('github'),
        git,
        committedFiles: reader,
        embedder: new MockEmbedder(),
        llm: {
          openai: throwing<LLMProvider>('openai'),
          anthropic: throwing<LLMProvider>('anthropic'),
          openrouter: throwing<LLMProvider>('openrouter'),
        },
      },
    });
  }

  async function newRepo(clonePath: string | null = '/clone') {
    const name = `ctx-${seq++}`;
    const [r] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}`, clonePath })
      .returning({ id: t.repos.id });
    return r!.id;
  }
  async function newAgent() {
    const [a] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId, name: `agent-${seq++}`, provider: 'openai', model: 'gpt-4o-mini', systemPrompt: 'x' })
      .returning({ id: t.agents.id });
    return a!.id;
  }
  async function newSkill() {
    const [s] = await pg.handle.db
      .insert(t.skills)
      .values({ workspaceId, name: `skill-${seq++}`, description: 'd', type: 'rubric', source: 'manual', body: 'b' })
      .returning({ id: t.skills.id });
    return s!.id;
  }

  it('lists the documents of the repository in order, with tokens and used_by (AC-1..4)', async () => {
    const app = await makeApp();
    const repoId = await newRepo();
    const agent = await newAgent();
    expect((await app.inject({ method: 'PUT', url: `/agents/${agent}/context`, payload: { repo_id: repoId, paths: ['specs/a.md'] } })).statusCode).toBe(200);

    const res = await app.inject({ method: 'GET', url: `/repos/${repoId}/context` });
    expect(res.statusCode).toBe(200);
    const body = ContextDocumentList.parse(res.json());
    expect(body.status).toBe('ready');
    expect(body.documents.map((x) => [x.path, x.source, x.state, x.tokens, x.used_by])).toEqual([
      ['specs/a.md', 'specs', 'ok', 100, 1],
      ['specs/b.md', 'specs', 'ok', 200, 0],
      ['docs/big.md', 'docs', 'too_large', null, 0],
      ['docs/c.md', 'docs', 'ok', 50, 0],
      ['docs/link.md', 'docs', 'unreadable', null, 0],
    ]);
    expect(body.tokens_total).toBe(350);
    await app.close();
  });

  it('is 200 not_cloned for a repository without a clone (AC-13)', async () => {
    const app = await makeApp();
    const repoId = await newRepo(null);
    const res = await app.inject({ method: 'GET', url: `/repos/${repoId}/context` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'not_cloned', commit: null, documents: [], tokens_total: 0 });
    await app.close();
  });

  it('returns one document text, and 404 for anything outside the list (AC-12)', async () => {
    const app = await makeApp();
    const repoId = await newRepo();
    const ok = await app.inject({ method: 'GET', url: `/repos/${repoId}/context/document`, query: { path: 'docs/c.md' } });
    expect(ok.statusCode).toBe(200);
    expect(ContextDocumentDetail.parse(ok.json())).toMatchObject({ path: 'docs/c.md', state: 'ok', content: 'c'.repeat(200) });

    const link = await app.inject({ method: 'GET', url: `/repos/${repoId}/context/document`, query: { path: 'docs/link.md' } });
    expect(link.json()).toMatchObject({ state: 'unreadable', content: null });

    for (const path of ['../../.env', 'README.md', 'specs/gone.md']) {
      const res = await app.inject({ method: 'GET', url: `/repos/${repoId}/context/document`, query: { path } });
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('not_found');
      expect(res.body).not.toContain('never listed');
    }
    expect((await app.inject({ method: 'GET', url: `/repos/${randomUUID()}/context` })).statusCode).toBe(404);
    expect(
      (await app.inject({ method: 'GET', url: `/repos/${randomUUID()}/context/document`, query: { path: 'specs/a.md' } })).statusCode,
    ).toBe(404);
    await app.close();
  });

  it('saves and reads the set of an agent and of a skill, with inherited and totals (AC-23, 24, 35, 36)', async () => {
    const app = await makeApp();
    const repoId = await newRepo();
    const otherRepo = await newRepo();
    const agent = await newAgent();
    const skill = await newSkill();
    await pg.handle.db.insert(t.agentSkills).values({ agentId: agent, skillId: skill, order: 0 });

    const putSkill = await app.inject({
      method: 'PUT',
      url: `/skills/${skill}/context`,
      payload: { repo_id: repoId, paths: ['specs/b.md', 'docs/c.md'] },
    });
    expect(putSkill.statusCode).toBe(200);
    expect(SkillContext.parse(putSkill.json()).tokens_total).toBe(250);

    const putAgent = await app.inject({
      method: 'PUT',
      url: `/agents/${agent}/context`,
      payload: { repo_id: repoId, paths: ['specs/a.md', 'specs/b.md'] },
    });
    expect(putAgent.statusCode).toBe(200);
    const got = AgentContext.parse((await app.inject({ method: 'GET', url: `/agents/${agent}/context`, query: { repo_id: repoId } })).json());
    expect(got.attached.map((a) => a.path)).toEqual(['specs/a.md', 'specs/b.md']);
    expect(got.inherited).toEqual([{ path: 'docs/c.md', state: 'ok', tokens: 50, skills: [expect.any(String)] }]);
    expect(got.tokens_total).toBe(350);

    const empty = AgentContext.parse((await app.inject({ method: 'GET', url: `/agents/${agent}/context`, query: { repo_id: otherRepo } })).json());
    expect(empty).toEqual({ attached: [], inherited: [], tokens_total: 0 });
    await app.close();
  });

  it.each([
    ['agent', newAgent],
    ['skill', newSkill],
  ] as const)('422 validation_error for the three cases of AC-31 on a %s, the stored set stays', async (kind, make) => {
    const app = await makeApp();
    const repoId = await newRepo();
    const id = await make();
    const url = `/${kind}s/${id}/context`;
    expect((await app.inject({ method: 'PUT', url, payload: { repo_id: repoId, paths: ['specs/a.md'] } })).statusCode).toBe(200);

    const tooMany = Array.from({ length: 101 }, (_, i) => `specs/p${i}.md`);
    for (const paths of [['specs/a.md', 'specs/a.md'], tooMany, ['specs/a.md', 'docs/big.md'], ['specs/a.md', 'specs/gone.md'], ['specs/a.md', 'docs/link.md']]) {
      const res = await app.inject({ method: 'PUT', url, payload: { repo_id: repoId, paths } });
      expect(res.statusCode).toBe(422);
      expect(res.json().error.code).toBe('validation_error');
    }
    const after = (await app.inject({ method: 'GET', url, query: { repo_id: repoId } })).json();
    expect(after.attached.map((a: { path: string }) => a.path)).toEqual(['specs/a.md']);
    await app.close();
  });

  it('404 for an unknown agent, skill and repository', async () => {
    const app = await makeApp();
    const repoId = await newRepo();
    const agent = await newAgent();
    for (const url of [`/agents/${randomUUID()}/context`, `/skills/${randomUUID()}/context`]) {
      expect((await app.inject({ method: 'GET', url, query: { repo_id: repoId } })).statusCode).toBe(404);
      expect((await app.inject({ method: 'PUT', url, payload: { repo_id: repoId, paths: [] } })).statusCode).toBe(404);
    }
    expect((await app.inject({ method: 'GET', url: `/agents/${agent}/context`, query: { repo_id: randomUUID() } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'PUT', url: `/agents/${agent}/context`, payload: { repo_id: randomUUID(), paths: [] } })).statusCode).toBe(404);
    await app.close();
  });

  it('keeps a missing path in the set while others change (AC-32)', async () => {
    const app = await makeApp();
    const repoId = await newRepo();
    const skill = await newSkill();
    await pg.handle.db.insert(t.skillContextDocuments).values({ skillId: skill, repoId, path: 'specs/removed.md', order: 0 });
    const res = await app.inject({
      method: 'PUT',
      url: `/skills/${skill}/context`,
      payload: { repo_id: repoId, paths: ['specs/removed.md', 'specs/a.md'] },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().attached).toEqual([
      { path: 'specs/removed.md', state: 'missing', tokens: null },
      { path: 'specs/a.md', state: 'ok', tokens: 100 },
    ]);
    expect(res.json().tokens_total).toBe(100);
    await app.close();
  });

  it('a save leaves the version and the history of the agent and the skill alone (AC-33), and touches no git network', async () => {
    const app = await makeApp();
    const repoId = await newRepo();
    const agent = await newAgent();
    const skill = await newSkill();
    const versions = async () => ({
      agent: (await pg.handle.db.select().from(t.agents).where(eq(t.agents.id, agent)))[0]!.version,
      agentHistory: (await pg.handle.db.select().from(t.agentVersions).where(eq(t.agentVersions.agentId, agent))).length,
      skill: (await pg.handle.db.select().from(t.skills).where(eq(t.skills.id, skill)))[0]!.version,
      skillHistory: (await pg.handle.db.select().from(t.skillVersions).where(eq(t.skillVersions.skillId, skill))).length,
    });
    const before = await versions();
    await app.inject({ method: 'PUT', url: `/agents/${agent}/context`, payload: { repo_id: repoId, paths: ['specs/a.md'] } });
    await app.inject({ method: 'PUT', url: `/skills/${skill}/context`, payload: { repo_id: repoId, paths: ['specs/b.md'] } });
    await app.inject({ method: 'GET', url: `/repos/${repoId}/context` });
    expect(await versions()).toEqual(before);
    expect(git.syncs).toEqual([]);
    expect(git.cloned).toEqual([]);
    await app.close();
  });
});
