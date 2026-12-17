import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { PrDetail, PrMeta } from '@devdigest/shared';
import type { Db, DbOrTx } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { PullLookupRepo, PullRefreshRepo } from './ports.js';

/**
 * pulls data-access layer: every query the PR list, PR detail and the manual
 * poll need. Lookups that start from a request are scoped by `workspaceId`.
 */

export type PullRow = typeof t.pullRequests.$inferSelect;
export type RepoRow = typeof t.repos.$inferSelect;
export type PrFileRow = typeof t.prFiles.$inferSelect;
export type PrCommitRow = typeof t.prCommits.$inferSelect;

export interface DiffStats {
  additions: number;
  deletions: number;
  filesCount: number;
}

export interface LatestReview {
  score: number | null;
  runId: string | null;
}

const toDate = (iso: string | null | undefined): Date | null => (iso ? new Date(iso) : null);

export class PullsRepository implements PullLookupRepo, PullRefreshRepo {
  constructor(private db: Db) {}

  /** Read-only lookup of a stored PR by number; scoped by workspace and repo. */
  async findPullIdByNumber(workspaceId: string, repoId: string, number: number): Promise<string | undefined> {
    const [row] = await this.db
      .select({ id: t.pullRequests.id })
      .from(t.pullRequests)
      .where(
        and(
          eq(t.pullRequests.workspaceId, workspaceId),
          eq(t.pullRequests.repoId, repoId),
          eq(t.pullRequests.number, number),
        ),
      );
    return row?.id;
  }

  async getRepo(workspaceId: string, repoId: string): Promise<RepoRow | undefined> {
    const [row] = await this.db
      .select()
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, repoId)));
    return row;
  }

  /** The repo a PR belongs to. The PR itself was already workspace-scoped. */
  async getRepoOfPull(repoId: string): Promise<RepoRow | undefined> {
    const [row] = await this.db.select().from(t.repos).where(eq(t.repos.id, repoId));
    return row;
  }

  async getPull(workspaceId: string, id: string): Promise<PullRow | undefined> {
    const [row] = await this.db
      .select()
      .from(t.pullRequests)
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, id)));
    return row;
  }

  async listByRepo(repoId: string): Promise<PullRow[]> {
    return this.db.select().from(t.pullRequests).where(eq(t.pullRequests.repoId, repoId));
  }

  /**
   * Import the PR list of a repo in ONE statement. Idempotent on
   * (repo_id, number): a PR that already exists only has the fields GitHub's
   * list payload can change refreshed (title, head sha, status, updated_at) —
   * diff stats come from the detail fetch and must not be zeroed by the list.
   * Returns how many PRs were written.
   */
  async upsertFromGitHub(workspaceId: string, repoId: string, pulls: PrMeta[]): Promise<number> {
    if (pulls.length === 0) return 0;
    await this.db
      .insert(t.pullRequests)
      .values(
        pulls.map((pr) => ({
          workspaceId,
          repoId,
          number: pr.number,
          title: pr.title,
          author: pr.author,
          branch: pr.branch,
          base: pr.base,
          headSha: pr.head_sha,
          additions: pr.additions,
          deletions: pr.deletions,
          filesCount: pr.files_count,
          status: pr.status,
          openedAt: toDate(pr.opened_at),
          updatedAt: toDate(pr.updated_at),
        })),
      )
      .onConflictDoUpdate({
        target: [t.pullRequests.repoId, t.pullRequests.number],
        set: {
          title: sql`excluded.title`,
          headSha: sql`excluded.head_sha`,
          status: sql`excluded.status`,
          updatedAt: sql`excluded.updated_at`,
        },
      });
    return pulls.length;
  }

  async updateDiffStats(prId: string, stats: DiffStats): Promise<void> {
    await this.db.update(t.pullRequests).set(stats).where(eq(t.pullRequests.id, prId));
  }

  async markRepoPolled(repoId: string): Promise<void> {
    await this.db.update(t.repos).set({ lastPolledAt: new Date() }).where(eq(t.repos.id, repoId));
  }

  /** Latest `review`-kind review per PR (score ring on the list). */
  async latestReviewByPr(prIds: string[]): Promise<Map<string, LatestReview>> {
    const latest = new Map<string, LatestReview>();
    if (prIds.length === 0) return latest;
    const rows = await this.db
      .select({ prId: t.reviews.prId, score: t.reviews.score, runId: t.reviews.runId })
      .from(t.reviews)
      .where(and(inArray(t.reviews.prId, prIds), eq(t.reviews.kind, 'review')))
      .orderBy(desc(t.reviews.createdAt));
    // Rows are newest-first → first seen per PR is the latest review.
    for (const rv of rows) {
      if (!latest.has(rv.prId)) latest.set(rv.prId, { score: rv.score, runId: rv.runId });
    }
    return latest;
  }

  /**
   * Total cost (USD) of ALL agent runs of each PR (every agent, every re-run).
   * Runs without a known cost add nothing; a PR with no priced run is absent.
   */
  async totalCostByPr(prIds: string[]): Promise<Map<string, number>> {
    const total = new Map<string, number>();
    if (prIds.length === 0) return total;
    const rows = await this.db
      .select({ prId: t.agentRuns.prId, costUsd: t.agentRuns.costUsd })
      .from(t.agentRuns)
      .where(inArray(t.agentRuns.prId, prIds));
    for (const run of rows) {
      if (run.prId === null || run.costUsd === null) continue;
      total.set(run.prId, (total.get(run.prId) ?? 0) + run.costUsd);
    }
    return total;
  }

  /**
   * Replace files + commits + stats of a PR as ONE unit. The row lock
   * serialises concurrent refreshes of the same PR (two open tabs), which
   * otherwise interleave their delete/insert pairs and duplicate rows.
   */
  async replaceDetail(prId: string, detail: PrDetail): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .select({ id: t.pullRequests.id })
        .from(t.pullRequests)
        .where(eq(t.pullRequests.id, prId))
        .for('update');
      await this.writeDetail(tx, prId, detail);
    });
  }

  /**
   * The refresh of a PR brief: what `replaceDetail` writes, plus the head commit and the title, in one
   * transaction that first locks the PR row. False: the PR is gone and nothing is written.
   */
  async refreshFromGitHub(prId: string, detail: PrDetail): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [locked] = await tx
        .select({ id: t.pullRequests.id })
        .from(t.pullRequests)
        .where(eq(t.pullRequests.id, prId))
        .for('update');
      if (!locked) return false;
      await this.writeDetail(tx, prId, detail);
      await tx
        .update(t.pullRequests)
        .set({ headSha: detail.head_sha, title: detail.title })
        .where(eq(t.pullRequests.id, prId));
      return true;
    });
  }

  /** Files, commits, body and diff stats of a PR; the caller holds the row lock. */
  private async writeDetail(tx: DbOrTx, prId: string, detail: PrDetail): Promise<void> {
    {
      await tx.delete(t.prFiles).where(eq(t.prFiles.prId, prId));
      if (detail.files.length > 0) {
        await tx.insert(t.prFiles).values(
          detail.files.map((f) => ({
            prId,
            path: f.path,
            additions: f.additions,
            deletions: f.deletions,
            patch: f.patch ?? null,
          })),
        );
      }
      await tx.delete(t.prCommits).where(eq(t.prCommits.prId, prId));
      if (detail.commits.length > 0) {
        await tx.insert(t.prCommits).values(
          detail.commits.map((c) => ({
            prId,
            sha: c.sha,
            message: c.message,
            author: c.author,
            committedAt: toDate(c.committed_at),
          })),
        );
      }
      await tx
        .update(t.pullRequests)
        .set({
          body: detail.body ?? null,
          // Diff stats aren't on GitHub's PR-list payload — backfill them from
          // the detail fetch so the Pull Requests list shows real size/files.
          additions: detail.additions,
          deletions: detail.deletions,
          filesCount: detail.files_count,
        })
        .where(eq(t.pullRequests.id, prId));
    }
  }

  async listFiles(prId: string): Promise<PrFileRow[]> {
    return this.db.select().from(t.prFiles).where(eq(t.prFiles.prId, prId));
  }

  async listCommits(prId: string): Promise<PrCommitRow[]> {
    return this.db.select().from(t.prCommits).where(eq(t.prCommits.prId, prId));
  }
}
