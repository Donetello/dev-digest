import type { FastifyBaseLogger } from 'fastify';
import type {
  GitHubClient,
  PrCommentInput,
  PrDetail,
  PrMeta,
  PrReviewComment,
} from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import { AppError, NotFoundError } from '../../platform/errors.js';
import { toPersistedDetail, toPrMeta } from './helpers.js';
import { PullsRepository, type PullRow, type RepoRow } from './repository.js';

/** Freshly imported PRs whose diff stats are backfilled per list request. */
const BACKFILL_LIMIT = 10;

/** What the service needs from the DI container (kept narrow on purpose). */
export interface PullsDeps {
  db: Db;
  github(): Promise<GitHubClient>;
}

/**
 * pulls business logic: PR import from GitHub (list + detail), the manual
 * poll, and the inline review comments proxied to GitHub.
 *
 * Local-first: reads never fail because GitHub is unreachable or no token is
 * configured — they serve what is already persisted. Only the GitHub calls are
 * guarded that way; a database failure is a real error and propagates.
 */
export class PullsService {
  private repo: PullsRepository;

  constructor(
    private deps: PullsDeps,
    private log: FastifyBaseLogger,
  ) {
    this.repo = new PullsRepository(deps.db);
  }

  /** PR list of a repo, synced from GitHub when possible. */
  async listForRepo(workspaceId: string, repoId: string): Promise<PrMeta[]> {
    const repo = await this.requireRepo(workspaceId, repoId);

    let gh: GitHubClient | null = null;
    try {
      gh = await this.deps.github();
    } catch (err) {
      this.log.warn({ err }, 'GitHub client unavailable (no token / offline); serving persisted PRs');
    }

    if (gh) {
      let pulls: PrMeta[] | null = null;
      try {
        pulls = await gh.listPullRequests({ owner: repo.owner, name: repo.name });
      } catch (err) {
        this.log.warn({ err }, 'GitHub PR sync skipped (no token / offline); serving persisted PRs');
      }
      if (pulls) await this.repo.upsertFromGitHub(workspaceId, repo.id, pulls);
    }

    const rows = await this.repo.listByRepo(repo.id);
    if (gh) await this.backfillDiffStats(gh, repo, rows);

    const prIds = rows.map((r) => r.id);
    const [latestReviewByPr, totalCostByPr] = await Promise.all([
      this.repo.latestReviewByPr(prIds),
      this.repo.totalCostByPr(prIds),
    ]);
    const now = Date.now();
    return rows.map((r) =>
      toPrMeta(r, {
        review: latestReviewByPr.get(r.id),
        costUsd: totalCostByPr.get(r.id) ?? null,
        now,
      }),
    );
  }

  /**
   * Diff stats aren't on GitHub's PR-list payload, so freshly imported PRs
   * land with zeroed size/diff. Backfill them from the detail endpoint so the
   * list shows real S/M/L + ± counts. Capped per request (each backfill is a
   * detail fetch) — the periodic refetch chips away at any remainder.
   * Mutates `rows` so the caller returns the fresh numbers.
   */
  private async backfillDiffStats(gh: GitHubClient, repo: RepoRow, rows: PullRow[]): Promise<void> {
    const needStats = rows
      .filter((r) => r.additions === 0 && r.deletions === 0 && r.filesCount === 0)
      .slice(0, BACKFILL_LIMIT);
    for (const r of needStats) {
      try {
        const detail = await gh.getPullRequest({ owner: repo.owner, name: repo.name }, r.number);
        const stats = {
          additions: detail.additions,
          deletions: detail.deletions,
          filesCount: detail.files_count,
        };
        await this.repo.updateDiffStats(r.id, stats);
        Object.assign(r, stats);
      } catch (err) {
        this.log.warn({ err, number: r.number }, 'PR diff-stat backfill skipped');
      }
    }
  }

  /** Full PR detail, refreshed from GitHub when possible. */
  async getDetail(workspaceId: string, prId: string): Promise<PrDetail> {
    const { pr, repo } = await this.requirePullAndRepo(workspaceId, prId);

    let detail: PrDetail | null = null;
    try {
      const gh = await this.deps.github();
      detail = await gh.getPullRequest({ owner: repo.owner, name: repo.name }, pr.number);
    } catch (err) {
      this.log.warn(
        { err },
        'GitHub PR detail refresh skipped (no token / offline); serving persisted detail',
      );
    }

    if (detail) {
      await this.repo.replaceDetail(pr.id, detail);
      return { ...detail, id: pr.id };
    }
    const [files, commits] = await Promise.all([
      this.repo.listFiles(pr.id),
      this.repo.listCommits(pr.id),
    ]);
    return toPersistedDetail(pr, files, commits);
  }

  /**
   * MANUAL refresh that ONLY syncs the PR list (new/updated PRs appear,
   * head_sha updates). Unlike the list read it fails loudly when GitHub is
   * unavailable — the user asked for a sync. It never triggers a review.
   */
  async pollRepo(workspaceId: string, repoId: string): Promise<{ synced: number }> {
    const repo = await this.requireRepo(workspaceId, repoId);
    const gh = await this.deps.github();
    const pulls = await gh.listPullRequests({ owner: repo.owner, name: repo.name });
    const synced = await this.repo.upsertFromGitHub(workspaceId, repo.id, pulls);
    await this.repo.markRepoPolled(repo.id);
    return { synced };
  }

  // ---- Inline review comments (Files changed tab) -------------------------
  // Proxied live to GitHub (no local persistence): the list reflects existing
  // PR comments; a post creates one immediately.

  async listComments(workspaceId: string, prId: string): Promise<PrReviewComment[]> {
    const { pr, repo } = await this.requirePullAndRepo(workspaceId, prId);
    let gh: GitHubClient;
    try {
      gh = await this.deps.github();
    } catch (err) {
      this.log.warn({ err }, 'GitHub client unavailable; serving no PR comments');
      return [];
    }
    try {
      return await gh.listReviewComments({ owner: repo.owner, name: repo.name }, pr.number);
    } catch (err) {
      this.log.warn({ err }, 'GitHub review-comments fetch skipped (offline / error)');
      return [];
    }
  }

  async postComment(
    workspaceId: string,
    prId: string,
    input: PrCommentInput,
  ): Promise<PrReviewComment> {
    const { pr, repo } = await this.requirePullAndRepo(workspaceId, prId);
    let gh: GitHubClient;
    try {
      gh = await this.deps.github();
    } catch {
      throw new AppError('github_unavailable', 'Connect a GitHub token to post comments.', 400);
    }
    try {
      return await gh.createReviewComment({ owner: repo.owner, name: repo.name }, pr.number, {
        commitId: pr.headSha,
        path: input.path,
        line: input.line,
        ...(input.side ? { side: input.side } : {}),
        body: input.body,
        ...(input.in_reply_to != null ? { inReplyTo: input.in_reply_to } : {}),
      });
    } catch (err) {
      // GitHub rejects comments on lines outside the diff / on closed PRs (422).
      const msg = err instanceof Error ? err.message : 'Failed to post the comment to GitHub.';
      throw new AppError('github_comment_failed', msg, 400, { cause: String(err) });
    }
  }

  private async requireRepo(workspaceId: string, repoId: string): Promise<RepoRow> {
    const repo = await this.repo.getRepo(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repo not found');
    return repo;
  }

  private async requirePullAndRepo(
    workspaceId: string,
    prId: string,
  ): Promise<{ pr: PullRow; repo: RepoRow }> {
    const pr = await this.repo.getPull(workspaceId, prId);
    if (!pr) throw new NotFoundError('Pull request not found');
    const repo = await this.repo.getRepoOfPull(pr.repoId);
    if (!repo) throw new NotFoundError('Repo not found');
    return { pr, repo };
  }
}
