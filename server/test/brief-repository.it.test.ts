import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { PrBrief, PrDetail } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import * as t from '../src/db/schema.js';
import { BriefRepository } from '../src/modules/reviews/repository/brief.repo.js';
import { PullsRepository } from '../src/modules/pulls/repository.js';
import type { StoredBrief } from '../src/modules/reviews/domain/brief-record.js';

/** AC-9, AC-51 (storage), EC-15, F-6 (reviews), AC-40 (freshness), A (refresh): the brief persistence on real Postgres. */

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) console.warn('[brief-repository] Docker not available - skipping integration tests.');

const brief = (marker: string): PrBrief => ({
  head_sha: 'h1',
  generated_at: '2026-12-15T10:00:10.000Z',
  summary: marker,
  risks: [],
  review_focus: [{ path: 'src/a.ts', reason: 'r', line: 4 }],
  gaps: [{ kind: 'files_cut', given: 150, total: 151 }],
  based_on: { intent: true, files: 25, findings: 3 },
  provider: 'openrouter',
  model: 'deepseek/deepseek-v4-flash',
  tokens_in: 1200,
  tokens_out: 300,
  cost_usd: 0.0012,
});
const record = (marker: string): StoredBrief => ({ brief: brief(marker), factsAt: '2026-12-15T10:00:00.000Z' });

d('BriefRepository (Postgres)', () => {
  let pg: PgFixture;
  let repo: BriefRepository;
  let pulls: PullsRepository;
  let ws: string;
  let repoId: string;
  let seq = 0;

  beforeAll(async () => {
    pg = await startPg();
    repo = new BriefRepository(pg.handle.db);
    pulls = new PullsRepository(pg.handle.db);
    const [w] = await pg.handle.db.insert(t.workspaces).values({ name: 'w1' }).returning({ id: t.workspaces.id });
    ws = w!.id;
    const [r] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: ws, owner: 'acme', name: 'shop', fullName: 'acme/shop' })
      .returning({ id: t.repos.id });
    repoId = r!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  async function newPr(over: Partial<typeof t.pullRequests.$inferInsert> = {}) {
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId: ws,
        repoId,
        number: ++seq,
        title: 'Old title',
        author: 'dev',
        branch: 'feat',
        base: 'main',
        headSha: 'h1',
        ...over,
      })
      .returning();
    return pr!;
  }

  async function newReview(prId: string, createdAt: Date, opts: { agentId?: string | null; ranAt?: Date; findings?: { file: string; line: number; dismissed?: boolean }[] } = {}) {
    let runId: string | null = null;
    if (opts.ranAt) {
      const [run] = await pg.handle.db
        .insert(t.agentRuns)
        .values({ workspaceId: ws, prId, ranAt: opts.ranAt })
        .returning({ id: t.agentRuns.id });
      runId = run!.id;
    }
    const [rev] = await pg.handle.db
      .insert(t.reviews)
      .values({ workspaceId: ws, prId, agentId: opts.agentId ?? null, runId, kind: 'review', createdAt })
      .returning({ id: t.reviews.id });
    for (const f of opts.findings ?? []) {
      await pg.handle.db.insert(t.findings).values({
        reviewId: rev!.id,
        file: f.file,
        startLine: f.line,
        endLine: f.line,
        severity: 'WARNING',
        category: 'bug',
        title: `finding ${f.line}`,
        rationale: 'why',
        confidence: 0.9,
        dismissedAt: f.dismissed ? new Date() : null,
      });
    }
    return rev!.id;
  }

  it('two saves leave one row, the newer one (AC-9)', async () => {
    const pr = await newPr();
    expect(await repo.read(pr.id)).toBeNull();
    expect(await repo.save(pr.id, record('first'))).toBe(true);
    expect(await repo.save(pr.id, record('second'))).toBe(true);
    const rows = await pg.handle.db.select().from(t.prBrief).where(eq(t.prBrief.prId, pr.id));
    expect(rows).toHaveLength(1);
    expect((await repo.read(pr.id))?.brief.summary).toBe('second');
  });

  it('a PR that is gone: false, nothing written (EC-15)', async () => {
    const id = randomUUID();
    expect(await repo.save(id, record('x'))).toBe(false);
    const rows = await pg.handle.db.select().from(t.prBrief).where(eq(t.prBrief.prId, id));
    expect(rows).toHaveLength(0);
  });

  it('stored JSON of another shape reads as null', async () => {
    const pr = await newPr();
    await pg.handle.db.insert(t.prBrief).values({ prId: pr.id, json: { intent: 'x', blast: {}, risks: [], history: [] } });
    expect(await repo.read(pr.id)).toBeNull();
  });

  it('a new repository on the same database reads the same brief with its provenance (AC-51)', async () => {
    const pr = await newPr();
    await repo.save(pr.id, record('kept'));
    const again = new BriefRepository(pg.handle.db);
    const read = await again.read(pr.id);
    expect(read).toEqual(record('kept'));
    expect(read?.brief).toMatchObject({
      provider: 'openrouter',
      model: 'deepseek/deepseek-v4-flash',
      tokens_in: 1200,
      tokens_out: 300,
      cost_usd: 0.0012,
      based_on: { intent: true, files: 25, findings: 3 },
    });
  });

  it('getPull is scoped by workspace and carries the repository', async () => {
    const pr = await newPr({ lastReviewedSha: 'h0' });
    expect(await repo.getPull(ws, pr.id)).toEqual({
      id: pr.id,
      number: pr.number,
      title: 'Old title',
      headSha: 'h1',
      lastReviewedSha: 'h0',
      repo: { owner: 'acme', name: 'shop' },
    });
    expect(await repo.getPull(randomUUID(), pr.id)).toBeUndefined();
  });

  it('listReviews: newest first, startedAt from the run, else from the review; findings with the dismissed mark', async () => {
    const pr = await newPr();
    const t1 = new Date('2026-12-15T09:00:00.000Z');
    const t2 = new Date('2026-12-15T10:00:00.000Z');
    const ran = new Date('2026-12-15T09:58:00.000Z');
    const agent = randomUUID();
    await newReview(pr.id, t1, { findings: [{ file: 'a.ts', line: 1 }] });
    await newReview(pr.id, t2, { agentId: agent, ranAt: ran, findings: [{ file: 'b.ts', line: 2 }, { file: 'b.ts', line: 3, dismissed: true }] });
    const reviews = await repo.listReviews(pr.id);
    expect(reviews.map((r) => r.startedAt)).toEqual([ran, t1]);
    expect(reviews[0]!.agentId).toBe(agent);
    expect(reviews[0]!.findings.map((f) => [f.startLine, f.dismissed]).sort()).toEqual([[2, false], [3, true]]);
    expect(reviews[0]!.findings[0]).toMatchObject({ file: 'b.ts', severity: 'WARNING' });
    expect(await repo.listReviews((await newPr()).id)).toEqual([]);
  });

  it('freshness gives the newest review and the Intent time', async () => {
    const pr = await newPr();
    expect(await repo.freshness(pr.id)).toEqual({ intentUpdatedAt: null, lastReviewAt: null });
    const early = new Date('2026-12-15T09:00:00.000Z');
    const late = new Date('2026-12-15T11:00:00.000Z');
    await newReview(pr.id, early);
    await newReview(pr.id, late);
    const at = new Date('2026-12-15T10:30:00.000Z');
    await pg.handle.db.insert(t.prIntent).values({ prId: pr.id, intent: 'i', updatedAt: at });
    expect(await repo.freshness(pr.id)).toEqual({ intentUpdatedAt: at, lastReviewAt: late });
  });

  const detail = (over: Partial<PrDetail> = {}): PrDetail => ({
    number: 1,
    title: 'New title',
    author: 'dev',
    branch: 'feat',
    base: 'main',
    head_sha: 'h2',
    additions: 5,
    deletions: 1,
    files_count: 2,
    status: 'open',
    body: 'b',
    files: [
      { path: 'src/a.ts', additions: 3, deletions: 1, patch: '@@' },
      { path: 'src/new.ts', additions: 2, deletions: 0, patch: '@@' },
    ],
    commits: [{ sha: 'h2', message: 'm', author: 'dev', committed_at: '2026-12-15T08:00:00Z', committer_date: '2026-12-15T08:01:00Z' }],
    ...over,
  });

  it('refreshFromGitHub replaces files and commits and sets the head commit and the title', async () => {
    const pr = await newPr();
    await pg.handle.db.insert(t.prFiles).values({ prId: pr.id, path: 'src/old.ts', additions: 1, deletions: 1 });
    await pg.handle.db.insert(t.prCommits).values({ prId: pr.id, sha: 'h1', message: 'old', author: 'dev' });
    expect(await pulls.refreshFromGitHub(pr.id, detail())).toBe(true);
    const files = await repo.listFiles(pr.id);
    expect(files.map((f) => f.path).sort()).toEqual(['src/a.ts', 'src/new.ts']);
    const commits = await pg.handle.db.select().from(t.prCommits).where(eq(t.prCommits.prId, pr.id));
    expect(commits.map((c) => c.sha)).toEqual(['h2']);
    const got = await repo.getPull(ws, pr.id);
    expect(got).toMatchObject({ headSha: 'h2', title: 'New title' });
  });

  it('refreshFromGitHub: two at once leave one set; a missing PR writes nothing', async () => {
    const pr = await newPr();
    const results = await Promise.all([pulls.refreshFromGitHub(pr.id, detail()), pulls.refreshFromGitHub(pr.id, detail())]);
    expect(results).toEqual([true, true]);
    expect(await repo.listFiles(pr.id)).toHaveLength(2);
    const commits = await pg.handle.db.select().from(t.prCommits).where(eq(t.prCommits.prId, pr.id));
    expect(commits).toHaveLength(1);

    const gone = randomUUID();
    expect(await pulls.refreshFromGitHub(gone, detail())).toBe(false);
    expect(await pg.handle.db.select().from(t.prFiles).where(eq(t.prFiles.prId, gone))).toHaveLength(0);
  });
});
