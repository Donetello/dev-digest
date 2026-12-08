import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import type { PrMeta } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { PullsRepository } from '../src/modules/pulls/repository.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const pr = (over: Partial<PrMeta> & { number: number }): PrMeta => ({
  title: `PR ${over.number}`,
  author: 'ann',
  branch: 'feat/x',
  base: 'main',
  head_sha: 'sha-1',
  additions: 0,
  deletions: 0,
  files_count: 0,
  status: 'open',
  opened_at: '2026-06-01T00:00:00Z',
  updated_at: '2026-06-01T03:00:00Z',
  ...over,
});

d('PullsRepository.upsertFromGitHub (Testcontainers pg)', () => {
  let pg: PgFixture;
  let repo: PullsRepository;
  let workspaceId: string;
  let repoId: string;

  beforeAll(async () => {
    pg = await startPg();
    ({ workspaceId } = await seed(pg.handle.db));
    const [row] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 's', name: 'sync', fullName: 's/sync' })
      .returning();
    repoId = row!.id;
    repo = new PullsRepository(pg.handle.db);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  const rows = () =>
    pg.handle.db.select().from(t.pullRequests).where(eq(t.pullRequests.repoId, repoId));

  it('an empty list writes nothing and does not fail', async () => {
    expect(await repo.upsertFromGitHub(workspaceId, repoId, [])).toBe(0);
    expect(await rows()).toHaveLength(0);
  });

  it('imports several PRs in one call, with opened_at', async () => {
    expect(await repo.upsertFromGitHub(workspaceId, repoId, [pr({ number: 1 }), pr({ number: 2 })])).toBe(2);
    const all = await rows();
    expect(all.map((r) => r.number).sort()).toEqual([1, 2]);
    expect(all.every((r) => r.openedAt?.toISOString() === '2026-06-01T00:00:00.000Z')).toBe(true);
  });

  it('a re-sync refreshes title/head/status/updated_at per row and keeps backfilled diff stats', async () => {
    const [one] = (await rows()).filter((r) => r.number === 1);
    await repo.updateDiffStats(one!.id, { additions: 40, deletions: 4, filesCount: 3 });

    await repo.upsertFromGitHub(workspaceId, repoId, [
      pr({ number: 1, title: 'Renamed', head_sha: 'sha-2', status: 'merged', updated_at: '2026-06-02T00:00:00Z' }),
      pr({ number: 2, title: 'Two again' }),
      pr({ number: 3 }),
    ]);

    const all = await rows();
    expect(all).toHaveLength(3);
    const byNumber = new Map(all.map((r) => [r.number, r]));
    expect(byNumber.get(1)).toMatchObject({
      id: one!.id,
      title: 'Renamed',
      headSha: 'sha-2',
      status: 'merged',
      additions: 40,
      deletions: 4,
      filesCount: 3,
    });
    expect(byNumber.get(1)!.updatedAt?.toISOString()).toBe('2026-06-02T00:00:00.000Z');
    expect(byNumber.get(2)!.title).toBe('Two again');
    expect(byNumber.get(2)!.headSha).toBe('sha-1');
  });
});
