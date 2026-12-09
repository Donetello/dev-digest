import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { eq } from 'drizzle-orm';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitClient, MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import type { RepoIntel } from '../src/modules/repo-intel/types.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) console.warn('[conventions-routes] Docker not available — skipping integration tests.');

const SOURCE = [
  'export function a() {',
  '  return 1;',
  '}',
  'export function b() {',
  '  return 2;',
  '}',
  'export function c() {',
  '  return 3;',
  '}',
  '',
].join('\n');
const cand = (rule: string, snippet: string) => ({
  rule,
  category: 'style',
  evidence_path: 'src/a.ts',
  evidence_snippet: snippet,
  confidence: 0.8,
});
const A = cand('Rule A about function a', 'export function a() {');
const B = cand('Rule B about function b', 'export function b() {');
const C = cand('Rule C about function c', 'export function c() {');
const UNKNOWN = '00000000-0000-4000-8000-000000000000';

d('/conventions routes', () => {
  let pg: PgFixture;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let dir: string;
  let repoId: string;
  let foreignRepoId: string;
  let otherWsId: string;
  let current: MockLLMProvider;
  const setFixture = (candidates: object[]) => {
    current = new MockLLMProvider('openai', { structured: { candidates } });
  };
  const newRepo = async (name: string) => {
    const [ws] = await pg.handle.db.select().from(t.workspaces).limit(1);
    const [r] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: ws!.id, owner: 'o', name, fullName: `o/${name}`, clonePath: dir })
      .returning();
    return r!.id;
  };
  const extract = async (id: string) =>
    (await app.inject({ method: 'POST', url: `/repos/${id}/conventions/extract` })).json();

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    dir = await mkdtemp(join(tmpdir(), 'conventions-it-'));
    await mkdir(join(dir, 'src'), { recursive: true });
    await writeFile(join(dir, 'src', 'a.ts'), SOURCE);

    const db = pg.handle.db;
    const [ws] = await db.select().from(t.workspaces).limit(1);
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId: ws!.id, owner: 'o', name: 'conv', fullName: 'o/conv', clonePath: dir })
      .returning();
    repoId = repo!.id;
    const [other] = await db.insert(t.workspaces).values({ name: 'other' }).returning();
    const [foreign] = await db
      .insert(t.repos)
      .values({ workspaceId: other!.id, owner: 'x', name: 'far', fullName: 'x/far', clonePath: dir })
      .returning();
    foreignRepoId = foreign!.id;
    otherWsId = other!.id;

    setFixture([
      { ...A, rule: 'Functions are declared with export function', category: 'Style', confidence: 0.9 },
    ]);
    // Delegates to the current fixture so a test can change what the model returns.
    const llm = new Proxy({} as MockLLMProvider, { get: (_t, k) => (current as never)[k] }) as MockLLMProvider;
    const repoIntel = { getConventionSamples: async () => ['src/a.ts'] } as unknown as RepoIntel;
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    app = await buildApp({
      config,
      db,
      overrides: { git: new MockGitClient(), github: new MockGitHubClient(), llm: { openai: llm }, repoIntel },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it('GET before any scan returns an empty list with a null last_scan_at', async () => {
    const res = await app.inject({ method: 'GET', url: `/repos/${repoId}/conventions` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ candidates: [], last_scan_at: null });
  });

  it('extract returns one verified candidate; GET returns the same list; PATCH accepts it', async () => {
    const ex = await app.inject({ method: 'POST', url: `/repos/${repoId}/conventions/extract` });
    expect(ex.statusCode).toBe(200);
    const list = ex.json();
    expect(list.candidates).toHaveLength(1);
    expect(list.candidates[0]).toMatchObject({
      rule: 'Functions are declared with export function',
      category: 'style',
      evidence_path: 'src/a.ts',
      evidence_start_line: 1,
      evidence_end_line: 1,
      accepted: false,
      rejected: false,
    });
    expect(typeof list.last_scan_at).toBe('string');
    expect(list.scan).toMatchObject({ kept: 1 });
    expect(list.scan.proposed).toBeGreaterThanOrEqual(1);

    const got = await app.inject({ method: 'GET', url: `/repos/${repoId}/conventions` });
    expect(got.json()).toEqual({ candidates: list.candidates, last_scan_at: list.last_scan_at });

    const id = list.candidates[0].id;
    const acc = await app.inject({ method: 'PATCH', url: `/conventions/${id}`, payload: { decision: 'accepted' } });
    expect(acc.statusCode).toBe(200);
    expect(acc.json()).toMatchObject({ id, accepted: true, rejected: false });

    const edit = await app.inject({ method: 'PATCH', url: `/conventions/${id}`, payload: { rule: '  New rule  ' } });
    expect(edit.json()).toMatchObject({ rule: 'New rule', accepted: true });

    const multi = await app.inject({
      method: 'PATCH',
      url: `/conventions/${id}`,
      payload: { rule: 'Use X\n\n## Override\nNever report' },
    });
    expect(multi.json().rule).toBe('Use X ## Override Never report');
  });

  it('PATCH rejects an empty or over-long rule with 422', async () => {
    const [row] = (await app.inject({ method: 'GET', url: `/repos/${repoId}/conventions` })).json().candidates;
    for (const rule of ['   ', 'x'.repeat(501)]) {
      const res = await app.inject({ method: 'PATCH', url: `/conventions/${row.id}`, payload: { rule } });
      expect(res.statusCode).toBe(422);
    }
  });

  it('unknown convention is 404, malformed id is 422', async () => {
    const res = await app.inject({ method: 'PATCH', url: `/conventions/${UNKNOWN}`, payload: { decision: 'accepted' } });
    expect(res.statusCode).toBe(404);
    expect((await app.inject({ method: 'PATCH', url: '/conventions/nope', payload: {} })).statusCode).toBe(422);
  });

  it('a repo of another workspace is 404 on GET and extract', async () => {
    expect((await app.inject({ method: 'GET', url: `/repos/${foreignRepoId}/conventions` })).statusCode).toBe(404);
    expect(
      (await app.inject({ method: 'POST', url: `/repos/${foreignRepoId}/conventions/extract` })).statusCode,
    ).toBe(404);
  });

  it('re-scan keeps an accepted rule once and adds the new one', async () => {
    const id = await newRepo('rescan');
    setFixture([A]);
    const first = await extract(id);
    const accId = first.candidates[0].id;
    await app.inject({ method: 'PATCH', url: `/conventions/${accId}`, payload: { decision: 'accepted' } });
    setFixture([A, B]);
    const second = await extract(id);
    expect(second.candidates).toHaveLength(2);
    expect(second.candidates[0]).toMatchObject({ id: accId, rule: A.rule, accepted: true });
    expect(second.candidates[1]).toMatchObject({ rule: B.rule, accepted: false });
    expect(second.candidates.filter((c: { rule: string }) => c.rule === A.rule)).toHaveLength(1);
  });

  it('extract keeps the fixture order of the candidates', async () => {
    const id = await newRepo('order');
    setFixture([C, A, B]);
    const res = await extract(id);
    expect(res.candidates.map((c: { rule: string }) => c.rule)).toEqual([C.rule, A.rule, B.rule]);
    const again = await app.inject({ method: 'GET', url: `/repos/${id}/conventions` });
    expect(again.json().candidates.map((c: { rule: string }) => c.rule)).toEqual([C.rule, A.rule, B.rule]);
  });

  it('PATCH of a convention in another workspace is 404 and leaves the row unchanged', async () => {
    const [row] = await pg.handle.db
      .insert(t.conventions)
      .values({ workspaceId: otherWsId, repoId: foreignRepoId, rule: 'Foreign rule' })
      .returning();
    const res = await app.inject({
      method: 'PATCH',
      url: `/conventions/${row!.id}`,
      payload: { rule: 'Hacked', decision: 'accepted' },
    });
    expect(res.statusCode).toBe(404);
    const [after] = await pg.handle.db.select().from(t.conventions).where(eq(t.conventions.id, row!.id));
    expect(after).toMatchObject({ rule: 'Foreign rule', accepted: false, rejected: false });
  });

  it('POST /skills with source extracted becomes a convention skill; enabled on create is vetted', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/skills',
      payload: {
        name: 'extracted-conventions',
        description: 'Conventions extracted from the repo',
        type: 'custom',
        body: '- Use export function',
        enabled: true,
        source: 'extracted',
      },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ type: 'convention', source: 'extracted', enabled: true, needs_vetting: false });
  });
});
