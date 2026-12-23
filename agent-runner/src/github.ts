const TIMEOUT_MS = 30_000;
/** The author of everything posted with the workflow's GITHUB_TOKEN. */
const BOT_LOGIN = 'github-actions[bot]';
const COMMENT_PAGES = 10;

export interface ReviewComment {
  path: string;
  line: number;
  body: string;
}

export class GitHubError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'GitHubError';
  }
}

export interface GitHubOptions {
  apiUrl: string;
  token: string | undefined;
  /** "owner/name" */
  repository: string;
}

export class GitHubClient {
  constructor(private readonly opts: GitHubOptions) {}

  private async request(method: string, path: string, accept: string, body?: unknown): Promise<Response> {
    const res = await fetch(`${this.opts.apiUrl}/repos/${this.opts.repository}${path}`, {
      method,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        Accept: accept,
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'devdigest-agent-runner',
        ...(this.opts.token ? { Authorization: `Bearer ${this.opts.token}` } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (res.ok) return res;
    // Only GitHub's own short `message`: the rest of an error body may quote what was sent.
    const reply = (await res.json().catch(() => null)) as { message?: unknown } | null;
    const reason = typeof reply?.message === 'string' ? `: ${reply.message}` : '';
    throw new GitHubError(res.status, `GitHub ${method} ${path} returned ${res.status}${reason}`);
  }

  private async json<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await this.request(method, path, 'application/vnd.github+json', body);
    return (await res.json()) as T;
  }

  async getDiff(baseSha: string, headSha: string): Promise<string> {
    const res = await this.request('GET', `/compare/${baseSha}...${headSha}`, 'application/vnd.github.diff');
    return res.text();
  }

  /** Always a COMMENT review: the required check blocks the merge, not the verdict. */
  async createReview(number: number, commitId: string, body: string, comments: ReviewComment[]): Promise<void> {
    await this.json('POST', `/pulls/${number}/reviews`, {
      commit_id: commitId,
      body,
      event: 'COMMENT',
      comments: comments.map((c) => ({ ...c, side: 'RIGHT' })),
    });
  }

  /** The id of this runner's earlier PR comment: marker and author must both match. */
  async findOwnComment(number: number, marker: string): Promise<number | null> {
    for (let page = 1; page <= COMMENT_PAGES; page++) {
      const comments = await this.json<{ id: number; body?: string; user: { login: string } | null }[]>(
        'GET',
        `/issues/${number}/comments?per_page=100&page=${page}`,
      );
      const own = comments.find((c) => c.user?.login === BOT_LOGIN && c.body?.startsWith(marker));
      if (own) return own.id;
      if (comments.length < 100) break;
    }
    return null;
  }

  async createComment(number: number, body: string): Promise<void> {
    await this.json('POST', `/issues/${number}/comments`, { body });
  }

  async updateComment(commentId: number, body: string): Promise<void> {
    await this.json('PATCH', `/issues/comments/${commentId}`, { body });
  }
}
