import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import * as t from '../src/db/schema.js';
import { OnboardingTourRepository } from '../src/modules/onboarding-tour/repository.js';
import type { TourRecord } from '../src/modules/onboarding-tour/domain/record.js';
import { RepoIntelRepository } from '../src/modules/repo-intel/repository.js';
import { RepoIntelService } from '../src/modules/repo-intel/service.js';
import { INDEXER_VERSION } from '../src/modules/repo-intel/constants.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) console.warn('[onboarding-tour-repository] Docker not available - skipping integration tests.');

const record = (marker: string, overview = marker): TourRecord => ({
  tour: {
    kind: 'full',
    skeleton_reason: null,
    basis: 'import_graph',
    main_language: 'JavaScript/TypeScript',
    commit: marker,
    generated_at: '2026-12-14T10:00:00.000Z',
    files_indexed: 1,
    files_total: 1,
    tree_files: 1,
    architecture: { overview, stack: [], nodes: [], edges: [], linked_paths: [] },
    critical_paths: [],
    reading_path: [],
    run_steps: [],
    readme_path: null,
    first_tasks: [],
  },
  last_generation: { at: '2026-12-14T10:00:00.000Z', model_requests: 1, tokens_in: 1, tokens_out: 1, cost_usd: null },
  last_failure: null,
});

d('OnboardingTourRepository (Postgres)', () => {
  let pg: PgFixture;
  let repo: OnboardingTourRepository;
  let ws: string;
  let seq = 0;

  beforeAll(async () => {
    pg = await startPg();
    repo = new OnboardingTourRepository(pg.handle.db);
    const [w] = await pg.handle.db.insert(t.workspaces).values({ name: 'w1' }).returning({ id: t.workspaces.id });
    ws = w!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  async function newRepo(workspaceId = ws) {
    const name = `r${seq++}`;
    const [r] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}`, clonePath: '/clone' })
      .returning({ id: t.repos.id });
    return r!.id;
  }

  const addJob = (repoId: string, status: 'queued' | 'running' | 'done' | 'failed', kind = 'clone') =>
    pg.handle.db.insert(t.jobs).values({ workspaceId: ws, kind, status, payload: { repoId } });

  it('getRepo: the repository of this workspace; another workspace and an unknown id -> undefined', async () => {
    const id = await newRepo();
    expect(await repo.getRepo(ws, id)).toEqual({ id, clonePath: '/clone' });
    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: 'other' }).returning({ id: t.workspaces.id });
    expect(await repo.getRepo(other!.id, id)).toBeUndefined();
    expect(await repo.getRepo(ws, randomUUID())).toBeUndefined();
  });

  it('two saves -> one row, the second wins (AC-13)', async () => {
    const id = await newRepo();
    expect(await repo.save(id, record('one'))).toBe(true);
    expect(await repo.save(id, record('two'))).toBe(true);
    const rows = await pg.handle.db.select().from(t.onboarding).where(eq(t.onboarding.repoId, id));
    expect(rows).toHaveLength(1);
    expect((await repo.read(id))?.tour?.commit).toBe('two');
  });

  it('a deleted repository -> false, nothing written', async () => {
    const id = await newRepo();
    await pg.handle.db.delete(t.repos).where(eq(t.repos.id, id));
    expect(await repo.save(id, record('x'))).toBe(false);
    expect(await pg.handle.db.select().from(t.onboarding).where(eq(t.onboarding.repoId, id))).toHaveLength(0);
  });

  it('read: nothing -> null; stored JSON of another shape -> null', async () => {
    const id = await newRepo();
    expect(await repo.read(id)).toBeNull();
    await pg.handle.db.insert(t.onboarding).values({ repoId: id, json: { sections: [{ body: 'old shape' }] } });
    expect(await repo.read(id)).toBeNull();
  });

  it('a text with the character U+0000 is saved without it (jsonb refuses it)', async () => {
    const id = await newRepo();
    expect(await repo.save(id, record('nul', 'a\u0000b'))).toBe(true);
    expect((await repo.read(id))?.tour?.architecture.overview).toBe('ab');
  });

  it('a tour is deleted with its repository', async () => {
    const id = await newRepo();
    await repo.save(id, record('gone'));
    await pg.handle.db.delete(t.repos).where(eq(t.repos.id, id));
    expect(await repo.read(id)).toBeNull();
  });

  describe('cloneJobActive', () => {
    it('queued and running count', async () => {
      const queued = await newRepo();
      const running = await newRepo();
      await addJob(queued, 'queued');
      await addJob(running, 'running');
      expect(await repo.cloneJobActive(queued)).toBe(true);
      expect(await repo.cloneJobActive(running)).toBe(true);
    });

    it('done, failed, another repository and another kind do not count', async () => {
      const id = await newRepo();
      const other = await newRepo();
      await addJob(id, 'done');
      await addJob(id, 'failed');
      await addJob(other, 'running');
      await addJob(id, 'running', 'repo-intel-index');
      expect(await repo.cloneJobActive(id)).toBe(false);
    });
  });

  describe('getIndexGraph (repo-intel facade)', () => {
    it('returns PageRank (not rank), edges from importer to imported, routes and declaring files', async () => {
      const id = await newRepo();
      const intel = new RepoIntelRepository(pg.handle.db);
      await intel.upsertIndexState({ repoId: id, lastIndexedSha: 'abc', indexerVersion: INDEXER_VERSION, status: 'full', filesIndexed: 2, filesSkipped: 0, stats: {} });
      await intel.replaceFileRank(id, [
        { filePath: 'src/a.ts', pagerank: 0.25, hotness: 0, rank: 9, percentile: 90 },
        { filePath: 'src/b.ts', pagerank: 0.75, hotness: 0, rank: 8, percentile: 50 },
      ]);
      await intel.replaceEdges(id, [{ fromFile: 'src/a.ts', toFile: 'src/b.ts' }]);
      await intel.replaceFileFacts(id, [
        { filePath: 'src/a.ts', endpoints: ['GET /x', 'POST /x'], crons: [] },
        { filePath: 'src/b.ts', endpoints: [], crons: ['* * * * *'] },
      ]);
      await intel.insertSymbols([
        { repoId: id, path: 'src/a.ts', name: 'f', kind: 'function', line: 1, endLine: 2, exported: true, signature: null, contentHash: 'h1' },
        { repoId: id, path: 'src/a.ts', name: 'g', kind: 'function', line: 3, endLine: 4, exported: true, signature: null, contentHash: 'h2' },
        { repoId: id, path: 'src/b.ts', name: 'T', kind: 'type', line: 1, endLine: 2, exported: true, signature: null, contentHash: 'h3' },
      ]);

      const svc = new RepoIntelService({ config: { repoIntelEnabled: true }, db: pg.handle.db } as never);
      const graph = await svc.getIndexGraph(id);
      expect([...graph.ranks].sort((x, y) => x.path.localeCompare(y.path))).toEqual([
        { path: 'src/a.ts', pagerank: 0.25 },
        { path: 'src/b.ts', pagerank: 0.75 },
      ]);
      expect(graph.edges).toEqual([{ from: 'src/a.ts', to: 'src/b.ts' }]);
      expect(graph.routes).toEqual([{ path: 'src/a.ts', count: 2 }]);
      expect(graph.declaring).toEqual(['src/a.ts']);
    });

    it('a repository without an index -> empty lists', async () => {
      const id = await newRepo();
      const svc = new RepoIntelService({ config: { repoIntelEnabled: true }, db: pg.handle.db } as never);
      expect(await svc.getIndexGraph(id)).toEqual({ ranks: [], edges: [], routes: [], declaring: [] });
    });

    it('does not touch the stored ranks (AC-25)', async () => {
      const id = await newRepo();
      const intel = new RepoIntelRepository(pg.handle.db);
      await intel.replaceFileRank(id, [{ filePath: 'a.ts', pagerank: 0.4, hotness: 0, rank: 0.4, percentile: 50 }]);
      const before = await pg.handle.db.select().from(t.fileRank).where(eq(t.fileRank.repoId, id));
      const svc = new RepoIntelService({ config: { repoIntelEnabled: true }, db: pg.handle.db } as never);
      await svc.getIndexGraph(id);
      await repo.save(id, record('x'));
      expect(await pg.handle.db.select().from(t.fileRank).where(eq(t.fileRank.repoId, id))).toEqual(before);
    });
  });
});
