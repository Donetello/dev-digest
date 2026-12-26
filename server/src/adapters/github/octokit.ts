import { Octokit } from 'octokit';
import type {
  GitHubClient,
  RepoRef,
  PrMeta,
  PrDetail,
  PrStatus,
  GitHubReviewPayload,
  CreateReviewCommentInput,
  PrReviewComment,
  OpenPrPayload,
  CommitFilesPayload,
  IssueMeta,
} from '@devdigest/shared';
import { extractClosingIssueRefs } from '@devdigest/reviewer-core';
import { withRetry, TimeoutError, type RetryOptions } from '../../platform/resilience.js';
import { AppError, ExternalServiceError } from '../../platform/errors.js';
import type { CiArtifactRef, CiGitHub, CiWorkflowRun, ClosingIssueReader } from '../../platform/ports.js';

/** Deadline for one HTTP request to GitHub. */
const DEFAULT_TIMEOUT_MS = 30_000;
const PAGE_SIZE = 100;
/** Upper bound of one paginated list (files / commits / review comments). */
const DEFAULT_MAX_LIST_ITEMS = 1000;

export interface TruncationInfo {
  /** What was cut short, e.g. "pull request files". */
  resource: string;
  repo: string;
  pullNumber: number;
  /** The configured upper bound. */
  limit: number;
  returned: number;
  /** How many GitHub says exist, when it tells us. */
  total?: number;
}

export interface OctokitClientOptions {
  /** Transport override — tests inject a fake; production uses the global fetch. */
  fetch?: typeof fetch;
  /** Deadline per HTTP request; the request is aborted when it passes. */
  timeoutMs?: number;
  /** Backoff tuning for the (only) retry layer, applied to idempotent reads. */
  retry?: Pick<RetryOptions, 'retries' | 'baseDelayMs' | 'maxDelayMs'>;
  /** Upper bound of one paginated list. */
  maxListItems?: number;
  /** Called when a list came back shorter than what exists. Defaults to a warning. */
  onTruncated?: (info: TruncationInfo) => void;
}

interface Page<T> {
  data: T[];
  headers: { link?: string };
}

/** Issues GitHub itself links to a PR as closed by it (a closing keyword, or the sidebar link). */
const CLOSING_ISSUES_QUERY = `
  query ($owner: String!, $name: String!, $number: Int!, $first: Int!) {
    repository(owner: $owner, name: $name) {
      pullRequest(number: $number) {
        closingIssuesReferences(first: $first) {
          nodes {
            number
            repository { name owner { login } }
          }
        }
      }
    }
  }
`;

/** How many closing references are requested; the intent step uses the first same-repo one. */
const CLOSING_ISSUES_PAGE = 5;

interface ClosingIssuesResponse {
  repository: {
    pullRequest: {
      closingIssuesReferences: {
        nodes: ({ number: number; repository: { name: string; owner: { login: string } } } | null)[] | null;
      } | null;
    } | null;
  } | null;
}

/** A failed `read`/`write` whose GitHub status was 404. */
function isNotFound(err: unknown): boolean {
  return err instanceof ExternalServiceError && statusOf(err.details) === 404;
}

function mapStatus(state: string, merged: boolean | undefined): PrStatus {
  if (merged) return 'merged';
  if (state === 'closed') return 'closed';
  return 'open';
}

function statusOf(err: unknown): number | undefined {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : undefined;
}

/**
 * Retry only what is transient on GitHub's side: 5xx (Octokit also reports a
 * failed connection as 500). Rate limits (403/429) belong to Octokit's
 * throttling plugin, and a timeout is not retried.
 */
function isTransient(err: unknown): boolean {
  if (err instanceof TimeoutError) return false;
  const status = statusOf(err);
  return status !== undefined && status >= 500;
}

function warnTruncated(info: TruncationInfo): void {
  console.warn(
    `[github] ${info.resource} of ${info.repo}#${info.pullNumber} truncated: got ${info.returned}` +
      `${info.total !== undefined ? ` of ${info.total}` : ''} (limit ${info.limit})`,
  );
}

/**
 * GitHubClient over Octokit REST — thin. PAT auth (fine-grained).
 * Reads PR list/detail/files/commits/issue; posts reviews; opens PRs.
 *
 * External-call policy (S-13):
 * - every HTTP request has a deadline that ABORTS it (AbortSignal);
 * - one retry layer: Octokit's own retry plugin is off, `withRetry` wraps reads;
 * - writes (POST/PATCH) are sent once — a 5xx can arrive after GitHub accepted
 *   the write, and a repeat would duplicate the review / comment / PR;
 * - lists are paginated up to `maxListItems`, and a short list is reported;
 * - failures surface as ExternalServiceError (status + GitHub's message, no token).
 */
export class OctokitGitHubClient implements GitHubClient, ClosingIssueReader, CiGitHub {
  private octokit: Octokit;
  private token: string;
  private timeoutMs: number;
  private retry: OctokitClientOptions['retry'];
  private maxListItems: number;
  private onTruncated: (info: TruncationInfo) => void;

  constructor(token: string, opts: OctokitClientOptions = {}) {
    this.octokit = new Octokit({
      auth: token,
      retry: { enabled: false },
      ...(opts.fetch ? { request: { fetch: opts.fetch } } : {}),
    });
    this.token = token;
    this.timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.retry = opts.retry;
    this.maxListItems = opts.maxListItems ?? DEFAULT_MAX_LIST_ITEMS;
    this.onTruncated = opts.onTruncated ?? warnTruncated;
  }

  // ---- call policy --------------------------------------------------------

  /** Run `fn`; when the deadline passes, abort `controller` and reject. */
  private async deadline<T>(controller: AbortController, fn: () => Promise<T>): Promise<T> {
    const ms = this.timeoutMs;
    if (!ms || ms <= 0) return fn();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new TimeoutError(ms));
      }, ms);
    });
    const work = fn();
    // After a timeout the aborted request rejects too; nobody awaits it any more.
    work.catch(() => undefined);
    try {
      return await Promise.race([work, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** One request with its own deadline + abort signal. */
  private once<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const controller = new AbortController();
    return this.deadline(controller, () => fn(controller.signal));
  }

  private toExternalError(what: string, err: unknown): AppError {
    if (err instanceof AppError) return err;
    if (err instanceof TimeoutError) {
      return new ExternalServiceError(`GitHub: ${what} timed out after ${this.timeoutMs}ms`);
    }
    const status = statusOf(err);
    const raw = err instanceof Error ? err.message : 'unknown error';
    const reason = raw.split(this.token).join('[redacted]');
    return new ExternalServiceError(
      `GitHub: ${what} failed${status !== undefined ? ` (${status})` : ''}: ${reason}`,
      status !== undefined ? { status } : undefined,
    );
  }

  /** Idempotent request: deadline + retry on transient failures. */
  private async read<T>(what: string, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
    try {
      return await withRetry(() => this.once(fn), { ...this.retry, isRetryable: isTransient });
    } catch (err) {
      throw this.toExternalError(what, err);
    }
  }

  /** Non-idempotent request: deadline, sent exactly once. */
  private async write<T>(what: string, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
    try {
      return await this.once(fn);
    } catch (err) {
      throw this.toExternalError(what, err);
    }
  }

  /**
   * Drain a paginated list (octokit.paginate.iterator) up to `maxListItems`.
   * Each page has its own deadline; the whole list is retried as one read.
   */
  private async list<T>(
    what: string,
    pages: (signal: AbortSignal) => AsyncIterable<Page<T>>,
  ): Promise<{ items: T[]; truncated: boolean }> {
    const drain = async () => {
      const controller = new AbortController();
      const iterator = pages(controller.signal)[Symbol.asyncIterator]();
      const items: T[] = [];
      for (;;) {
        const step = await this.deadline(controller, () => iterator.next());
        if (step.done) return { items, truncated: false };
        items.push(...step.value.data);
        const hasNext = step.value.headers.link?.includes('rel="next"') ?? false;
        if (items.length > this.maxListItems || (items.length === this.maxListItems && hasNext)) {
          return { items: items.slice(0, this.maxListItems), truncated: true };
        }
      }
    };
    try {
      return await withRetry(drain, { ...this.retry, isRetryable: isTransient });
    } catch (err) {
      throw this.toExternalError(what, err);
    }
  }

  // ---- reads --------------------------------------------------------------

  async listPullRequests(repo: RepoRef): Promise<PrMeta[]> {
    // Fetch open + recently merged/closed (most-recently-updated first) so
    // the list shows which PRs are merged vs still open — not just open.
    // Deliberately one page: the 50 most recently updated PRs.
    const res = await this.read('list pull requests', (signal) =>
      this.octokit.rest.pulls.list({
        owner: repo.owner,
        repo: repo.name,
        state: 'all',
        sort: 'updated',
        direction: 'desc',
        per_page: 50,
        request: { signal },
      }),
    );
    return res.data.map((pr) => ({
      number: pr.number,
      title: pr.title,
      author: pr.user?.login ?? 'unknown',
      branch: pr.head.ref,
      base: pr.base.ref,
      head_sha: pr.head.sha,
      additions: 0,
      deletions: 0,
      files_count: 0, // not present on the list payload; populated by getPullRequest
      status: mapStatus(pr.state, Boolean(pr.merged_at)) as PrStatus,
      opened_at: pr.created_at,
      updated_at: pr.updated_at,
    }));
  }

  async getPullRequest(repo: RepoRef, n: number): Promise<PrDetail> {
    const target = { owner: repo.owner, repo: repo.name, pull_number: n };
    const { data: pr } = await this.read('get pull request', (signal) =>
      this.octokit.rest.pulls.get({ ...target, request: { signal } }),
    );
    const files = await this.list('list pull request files', (signal) =>
      this.octokit.paginate.iterator(this.octokit.rest.pulls.listFiles, {
        ...target,
        per_page: PAGE_SIZE,
        request: { signal },
      }),
    );
    const commits = await this.list('list pull request commits', (signal) =>
      this.octokit.paginate.iterator(this.octokit.rest.pulls.listCommits, {
        ...target,
        per_page: PAGE_SIZE,
        request: { signal },
      }),
    );
    // Visible truncation: our bound was hit, or GitHub itself returned fewer
    // entries than the PR has (it caps files at 3000 and commits at 250).
    const report = (
      resource: string,
      list: { items: unknown[]; truncated: boolean },
      total: number | undefined,
    ) => {
      const short = typeof total === 'number' && list.items.length < total;
      if (!list.truncated && !short) return;
      this.onTruncated({
        resource,
        repo: `${repo.owner}/${repo.name}`,
        pullNumber: n,
        limit: this.maxListItems,
        returned: list.items.length,
        total,
      });
    };
    report('pull request files', files, pr.changed_files);
    report('pull request commits', commits, pr.commits);

    const linkedIssue = await this.resolveLinkedIssue(repo, pr.body ?? '');
    return {
      number: pr.number,
      title: pr.title,
      author: pr.user?.login ?? 'unknown',
      branch: pr.head.ref,
      base: pr.base.ref,
      head_sha: pr.head.sha,
      additions: pr.additions,
      deletions: pr.deletions,
      files_count: pr.changed_files,
      status: mapStatus(pr.state, Boolean(pr.merged_at)) as PrStatus,
      opened_at: pr.created_at,
      updated_at: pr.updated_at,
      body: pr.body,
      files: files.items.map((f) => ({
        path: f.filename,
        additions: f.additions,
        deletions: f.deletions,
        patch: f.patch,
      })),
      commits: commits.items.map((c) => ({
        sha: c.sha,
        message: c.commit.message,
        author: c.commit.author?.name ?? c.author?.login ?? 'unknown',
        committed_at: c.commit.author?.date,
        committer_date: c.commit.committer?.date ?? null,
      })),
      linked_issue: linkedIssue,
    };
  }

  /**
   * Linked issue = the first issue of THIS repo the PR body closes through a
   * closing keyword (`Closes #123`). A bare `#123` is only a mention, not a ticket.
   */
  private async resolveLinkedIssue(repo: RepoRef, body: string): Promise<IssueMeta | undefined> {
    const first = extractClosingIssueRefs(body, repo)[0];
    if (first === undefined) return undefined;
    try {
      return await this.getIssue(repo, first);
    } catch {
      return undefined;
    }
  }

  /** The issues GitHub links as closed by this PR, in GitHub's order (one retry layer, one deadline). */
  async closingIssueRefs(
    repo: RepoRef,
    prNumber: number,
  ): Promise<{ owner: string; name: string; number: number }[]> {
    const data = await this.read('list closing issues', (signal) =>
      this.octokit.graphql<ClosingIssuesResponse>(CLOSING_ISSUES_QUERY, {
        owner: repo.owner,
        name: repo.name,
        number: prNumber,
        first: CLOSING_ISSUES_PAGE,
        request: { signal },
      }),
    );
    const nodes = data.repository?.pullRequest?.closingIssuesReferences?.nodes ?? [];
    const out: { owner: string; name: string; number: number }[] = [];
    for (const node of nodes) {
      if (!node || !node.repository) continue;
      out.push({ owner: node.repository.owner.login, name: node.repository.name, number: node.number });
    }
    return out;
  }

  /** Shape an Octokit review-comment payload into our DTO. */
  private mapReviewComment(c: {
    id: number;
    path: string;
    line?: number | null;
    original_line?: number | null;
    side?: string | null;
    body: string;
    user: { login: string } | null;
    created_at: string;
    html_url: string;
    in_reply_to_id?: number;
  }): PrReviewComment {
    return {
      id: c.id,
      path: c.path,
      line: c.line ?? null,
      original_line: c.original_line ?? null,
      side: c.side === 'LEFT' ? 'LEFT' : 'RIGHT',
      body: c.body,
      user: c.user?.login ?? 'unknown',
      created_at: c.created_at,
      html_url: c.html_url,
      in_reply_to_id: c.in_reply_to_id ?? null,
      // GitHub drops `line` when the comment can no longer be placed on the diff.
      is_outdated: c.line == null,
    };
  }

  async listReviewComments(repo: RepoRef, n: number): Promise<PrReviewComment[]> {
    const comments = await this.list('list review comments', (signal) =>
      this.octokit.paginate.iterator(this.octokit.rest.pulls.listReviewComments, {
        owner: repo.owner,
        repo: repo.name,
        pull_number: n,
        per_page: PAGE_SIZE,
        request: { signal },
      }),
    );
    if (comments.truncated) {
      this.onTruncated({
        resource: 'review comments',
        repo: `${repo.owner}/${repo.name}`,
        pullNumber: n,
        limit: this.maxListItems,
        returned: comments.items.length,
      });
    }
    return comments.items.map((c) => this.mapReviewComment(c));
  }

  async findOpenPr(repo: RepoRef, branch: string): Promise<{ url: string } | null> {
    const res = await this.read('find open pull request', (signal) =>
      this.octokit.rest.pulls.list({
        owner: repo.owner,
        repo: repo.name,
        state: 'open',
        head: `${repo.owner}:${branch}`,
        per_page: 1,
        request: { signal },
      }),
    );
    const pr = res.data[0];
    return pr ? { url: pr.html_url } : null;
  }

  async getIssue(repo: RepoRef, n: number): Promise<IssueMeta> {
    const res = await this.read('get issue', (signal) =>
      this.octokit.rest.issues.get({
        owner: repo.owner,
        repo: repo.name,
        issue_number: n,
        request: { signal },
      }),
    );
    return {
      number: res.data.number,
      title: res.data.title,
      body: res.data.body,
      state: res.data.state,
    };
  }

  async currentLogin(): Promise<string> {
    const res = await this.read('get authenticated user', (signal) =>
      this.octokit.rest.users.getAuthenticated({ request: { signal } }),
    );
    return res.data.login;
  }

  // ---- CI (Actions) reads ---------------------------------------------------

  async repoSecretStatus(repo: RepoRef, name: string): Promise<'set' | 'not_set' | 'unknown'> {
    try {
      // Returns the secret's name and dates only; GitHub never returns its value.
      await this.read('get repository secret', (signal) =>
        this.octokit.rest.actions.getRepoSecret({
          owner: repo.owner,
          repo: repo.name,
          secret_name: name,
          request: { signal },
        }),
      );
      return 'set';
    } catch (err) {
      return isNotFound(err) ? 'not_set' : 'unknown';
    }
  }

  async listWorkflowRuns(repo: RepoRef, workflowFile: string, limit: number): Promise<CiWorkflowRun[]> {
    try {
      const res = await this.read('list workflow runs', (signal) =>
        this.octokit.rest.actions.listWorkflowRuns({
          owner: repo.owner,
          repo: repo.name,
          workflow_id: workflowFile,
          event: 'pull_request',
          status: 'completed',
          per_page: limit,
          request: { signal },
        }),
      );
      return res.data.workflow_runs.map((run) => ({
        id: String(run.id),
        attempt: run.run_attempt ?? 1,
        event: run.event,
        path: run.path.split('@')[0]!,
        headSha: run.head_sha,
        repositoryId: run.repository.id,
        htmlUrl: run.html_url,
        // `created_at` stays the same on a re-run.
        createdAt: run.run_started_at ?? run.created_at,
        pullNumbers: (run.pull_requests ?? []).map((pr) => pr.number),
      }));
    } catch (err) {
      // The workflow file is not in the repository (yet).
      if (isNotFound(err)) return [];
      throw err;
    }
  }

  async listArtifacts(repo: RepoRef, runId: string): Promise<CiArtifactRef[]> {
    const res = await this.read('list run artifacts', (signal) =>
      this.octokit.rest.actions.listWorkflowRunArtifacts({
        owner: repo.owner,
        repo: repo.name,
        run_id: Number(runId),
        per_page: PAGE_SIZE,
        request: { signal },
      }),
    );
    return res.data.artifacts.map((a) => ({
      id: a.id,
      name: a.name,
      sizeBytes: a.size_in_bytes,
      digest: (a as { digest?: string | null }).digest ?? null,
      expired: a.expired,
      createdAt: a.created_at ?? '',
    }));
  }

  async downloadArtifact(repo: RepoRef, artifactId: number): Promise<Buffer> {
    const res = await this.read('download artifact', (signal) =>
      this.octokit.rest.actions.downloadArtifact({
        owner: repo.owner,
        repo: repo.name,
        artifact_id: artifactId,
        archive_format: 'zip',
        request: { signal },
      }),
    );
    return Buffer.from(res.data as ArrayBuffer);
  }

  async pullNumbersForCommit(repo: RepoRef, sha: string): Promise<number[]> {
    const res = await this.read('list pull requests of a commit', (signal) =>
      this.octokit.rest.repos.listPullRequestsAssociatedWithCommit({
        owner: repo.owner,
        repo: repo.name,
        commit_sha: sha,
        request: { signal },
      }),
    );
    return res.data.map((pr) => pr.number);
  }

  // ---- writes (never retried) ---------------------------------------------

  async postReview(
    repo: RepoRef,
    n: number,
    review: GitHubReviewPayload,
  ): Promise<{ id: string }> {
    const res = await this.write('post review', (signal) =>
      this.octokit.rest.pulls.createReview({
        owner: repo.owner,
        repo: repo.name,
        pull_number: n,
        body: review.body,
        event: review.event,
        comments: review.comments?.map((c) => ({
          path: c.path,
          line: c.line,
          body: c.body,
        })),
        request: { signal },
      }),
    );
    return { id: String(res.data.id) };
  }

  async createReviewComment(
    repo: RepoRef,
    n: number,
    input: CreateReviewCommentInput,
  ): Promise<PrReviewComment> {
    if (input.inReplyTo != null) {
      const replyTo = input.inReplyTo;
      const res = await this.write('reply to review comment', (signal) =>
        this.octokit.rest.pulls.createReplyForReviewComment({
          owner: repo.owner,
          repo: repo.name,
          pull_number: n,
          comment_id: replyTo,
          body: input.body,
          request: { signal },
        }),
      );
      return this.mapReviewComment(res.data);
    }
    const res = await this.write('create review comment', (signal) =>
      this.octokit.rest.pulls.createReviewComment({
        owner: repo.owner,
        repo: repo.name,
        pull_number: n,
        commit_id: input.commitId,
        path: input.path,
        line: input.line,
        side: input.side ?? 'RIGHT',
        body: input.body,
        request: { signal },
      }),
    );
    return this.mapReviewComment(res.data);
  }

  async openPullRequest(repo: RepoRef, payload: OpenPrPayload): Promise<{ url: string }> {
    const res = await this.write('open pull request', (signal) =>
      this.octokit.rest.pulls.create({
        owner: repo.owner,
        repo: repo.name,
        title: payload.title,
        head: payload.head,
        base: payload.base,
        body: payload.body,
        request: { signal },
      }),
    );
    return { url: res.data.html_url };
  }

  async commitFiles(
    repo: RepoRef,
    payload: CommitFilesPayload & { fresh?: boolean },
  ): Promise<{ branch: string }> {
    const owner = repo.owner;
    const name = repo.name;
    const g = this.octokit.rest.git;

    // Parent commit: the target branch if it already exists (unless `fresh`), else the base.
    let parentSha: string | undefined;
    let branchExists = false;
    try {
      const ref = await this.read('get branch ref', (signal) =>
        g.getRef({ owner, repo: name, ref: `heads/${payload.branch}`, request: { signal } }),
      );
      if (!payload.fresh) parentSha = ref.data.object.sha;
      branchExists = true;
    } catch {
      // No such branch yet.
    }
    if (parentSha === undefined) {
      const baseRef = await this.read('get base ref', (signal) =>
        g.getRef({ owner, repo: name, ref: `heads/${payload.base}`, request: { signal } }),
      );
      parentSha = baseRef.data.object.sha;
    }

    // New tree layered on the parent's tree (so unrelated files are kept).
    const parent = parentSha;
    const parentCommit = await this.read('get parent commit', (signal) =>
      g.getCommit({ owner, repo: name, commit_sha: parent, request: { signal } }),
    );
    const tree = await this.write('create tree', (signal) =>
      g.createTree({
        owner,
        repo: name,
        base_tree: parentCommit.data.tree.sha,
        tree: payload.files.map((f) => ({
          path: f.path,
          mode: '100644',
          type: 'blob',
          content: f.contents,
        })),
        request: { signal },
      }),
    );

    const commit = await this.write('create commit', (signal) =>
      g.createCommit({
        owner,
        repo: name,
        message: payload.message,
        tree: tree.data.sha,
        parents: [parentSha],
        request: { signal },
      }),
    );

    if (branchExists) {
      await this.write('update branch ref', (signal) =>
        g.updateRef({
          owner,
          repo: name,
          ref: `heads/${payload.branch}`,
          sha: commit.data.sha,
          force: true,
          request: { signal },
        }),
      );
    } else {
      await this.write('create branch ref', (signal) =>
        g.createRef({
          owner,
          repo: name,
          ref: `refs/heads/${payload.branch}`,
          sha: commit.data.sha,
          request: { signal },
        }),
      );
    }
    return { branch: payload.branch };
  }
}
