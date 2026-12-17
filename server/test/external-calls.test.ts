import { describe, it, expect } from 'vitest';
import { OctokitGitHubClient } from '../src/adapters/github/octokit.js';
import { OpenAIProvider } from '../src/adapters/llm/openai.js';
import { AnthropicProvider } from '../src/adapters/llm/anthropic.js';

/**
 * S-13 — external calls. The real adapters run against an injected `fetch`, so
 * the SDKs' own timeout/retry/pagination behaviour is exercised with no network.
 */

const HANG = Symbol('hang');
type Reply = Response | typeof HANG;

interface Call {
  method: string;
  path: string;
  page: number;
  signal: AbortSignal | undefined;
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

/** A `fetch` that records every call and can hang until its signal aborts. */
function fakeFetch(handler: (call: Call) => Reply) {
  const calls: Call[] = [];
  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    const href =
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href);
    const signal = init?.signal ?? undefined;
    const call: Call = {
      method: (init?.method ?? 'GET').toUpperCase(),
      path: url.pathname,
      page: Number(url.searchParams.get('page') ?? '1'),
      signal,
    };
    calls.push(call);
    const reply = handler(call);
    if (reply !== HANG) return reply;
    return new Promise<Response>((_, reject) => {
      const fail = () => {
        const err = new Error('This operation was aborted');
        err.name = 'AbortError';
        reject(err);
      };
      if (signal?.aborted) fail();
      else signal?.addEventListener('abort', fail);
    });
  }) as typeof fetch;
  return { fn, calls };
}

const FAST_RETRY = { baseDelayMs: 1, maxDelayMs: 2 };
const REPO = { owner: 'o', name: 'r' };
const TOKEN = 'not-a-real-token';

const prPayload = {
  number: 7,
  title: 'big PR',
  user: { login: 'dev' },
  head: { ref: 'feat', sha: 'abc' },
  base: { ref: 'main' },
  additions: 1,
  deletions: 0,
  changed_files: 250,
  state: 'open',
  merged_at: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  body: '',
};

/** Serve `total` items as GitHub pages of `per_page=100` with a Link header. */
function paged(call: Call, total: number, make: (i: number) => unknown): Response {
  const start = (call.page - 1) * 100;
  const items = Array.from({ length: Math.max(0, Math.min(100, total - start)) }, (_, i) =>
    make(start + i),
  );
  const hasNext = start + 100 < total;
  const link = `<https://api.github.com${call.path}?per_page=100&page=${call.page + 1}>; rel="next"`;
  return json(items, 200, hasNext ? { link } : {});
}

function bigPrHandler(totalFiles: number, totalCommits = 1) {
  return (call: Call): Reply => {
    if (call.path.endsWith('/pulls/7')) return json(prPayload);
    if (call.path.endsWith('/pulls/7/files')) {
      return paged(call, totalFiles, (i) => ({
        filename: `src/f${i}.ts`,
        additions: 1,
        deletions: 0,
        patch: '@@',
      }));
    }
    if (call.path.endsWith('/pulls/7/commits')) {
      return paged(call, totalCommits, (i) => ({
        sha: `sha${i}`,
        commit: { message: `c${i}`, author: { name: 'dev', date: '2026-01-01T00:00:00Z' } },
        author: { login: 'dev' },
      }));
    }
    return json({ message: 'Not Found' }, 404);
  };
}

describe('S-13 GitHub adapter', () => {
  it('a timed-out GitHub request is aborted, not left running', async () => {
    const { fn, calls } = fakeFetch(() => HANG);
    // 300ms, not 50: Octokit's throttling queue needs a few ms before the first fetch.
    const gh = new OctokitGitHubClient(TOKEN, { fetch: fn, timeoutMs: 300, retry: FAST_RETRY });
    await expect(gh.currentLogin()).rejects.toThrow(/timed out/i);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.signal?.aborted).toBe(true);
  });

  it('a failing GitHub read is attempted by one retry layer only (at most 4 requests)', async () => {
    const { fn, calls } = fakeFetch(() => json({ message: 'boom' }, 500));
    const gh = new OctokitGitHubClient(TOKEN, { fetch: fn, retry: FAST_RETRY });
    await expect(gh.currentLogin()).rejects.toThrow();
    expect(calls.length).toBeGreaterThan(1); // reads are still retried
    expect(calls.length).toBeLessThanOrEqual(4);
  });

  it('a rate-limited (429) read is left to Octokit throttling, not multiplied by our retry', async () => {
    const { fn, calls } = fakeFetch(() => json({ message: 'slow down' }, 429, { 'retry-after': '0' }));
    const gh = new OctokitGitHubClient(TOKEN, { fetch: fn, retry: FAST_RETRY });
    await expect(gh.currentLogin()).rejects.toThrow();
    expect(calls.length).toBeLessThanOrEqual(2);
  });

  it.each([
    [
      'postReview',
      (gh: OctokitGitHubClient) => gh.postReview(REPO, 7, { body: 'x', event: 'COMMENT' }),
    ],
    [
      'createReviewComment',
      (gh: OctokitGitHubClient) =>
        gh.createReviewComment(REPO, 7, { commitId: 'abc', path: 'a.ts', line: 1, body: 'x' }),
    ],
    [
      'openPullRequest',
      (gh: OctokitGitHubClient) =>
        gh.openPullRequest(REPO, { title: 't', head: 'h', base: 'main', body: 'b' }),
    ],
  ])('%s (non-idempotent POST) is sent once even when GitHub answers 502', async (_name, run) => {
    const { fn, calls } = fakeFetch(() => json({ message: 'bad gateway' }, 502));
    const gh = new OctokitGitHubClient(TOKEN, { fetch: fn, retry: FAST_RETRY });
    await expect(run(gh)).rejects.toThrow();
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
  });

  it('commitFiles does not repeat its writes when one of them fails with 502', async () => {
    const { fn, calls } = fakeFetch((call) => {
      if (call.method === 'GET' && call.path.includes('/git/ref/')) {
        return json({ object: { sha: 'parent' } });
      }
      if (call.method === 'GET' && call.path.includes('/git/commits/')) {
        return json({ tree: { sha: 'tree0' } });
      }
      if (call.method === 'POST' && call.path.endsWith('/git/trees')) return json({ sha: 'tree1' }, 201);
      return json({ message: 'bad gateway' }, 502); // POST /git/commits
    });
    const gh = new OctokitGitHubClient(TOKEN, { fetch: fn, retry: FAST_RETRY });
    await expect(
      gh.commitFiles(REPO, {
        branch: 'b',
        base: 'main',
        message: 'm',
        files: [{ path: 'a.md', contents: 'x' }],
      }),
    ).rejects.toThrow();
    expect(calls.filter((c) => c.method === 'POST' && c.path.endsWith('/git/trees'))).toHaveLength(1);
    expect(calls.filter((c) => c.method === 'POST' && c.path.endsWith('/git/commits'))).toHaveLength(1);
  });

  it('getPullRequest returns every file of a PR with more than 100 files', async () => {
    const { fn } = fakeFetch(bigPrHandler(250, 120));
    const gh = new OctokitGitHubClient(TOKEN, { fetch: fn, retry: FAST_RETRY });
    const pr = await gh.getPullRequest(REPO, 7);
    expect(pr.files).toHaveLength(250);
    expect(pr.files[249]!.path).toBe('src/f249.ts');
    expect(pr.commits).toHaveLength(120);
  });

  it('getPullRequest maps the committer date of a commit; committed_at stays the author date (F-6)', async () => {
    const { fn } = fakeFetch((call) => {
      if (call.path.endsWith('/pulls/7')) return json(prPayload);
      if (call.path.endsWith('/pulls/7/files')) return paged(call, 0, () => ({}));
      if (call.path.endsWith('/pulls/7/commits')) {
        return paged(call, 2, (i) => ({
          sha: `sha${i}`,
          commit: {
            message: `c${i}`,
            author: { name: 'dev', date: '2026-01-01T00:00:00Z' },
            ...(i === 0 ? { committer: { name: 'dev', date: '2026-02-02T00:00:00Z' } } : {}),
          },
          author: { login: 'dev' },
        }));
      }
      return json({ message: 'Not Found' }, 404);
    });
    const gh = new OctokitGitHubClient(TOKEN, { fetch: fn, retry: FAST_RETRY });
    const pr = await gh.getPullRequest(REPO, 7);
    expect(pr.commits[0]).toMatchObject({ committed_at: '2026-01-01T00:00:00Z', committer_date: '2026-02-02T00:00:00Z' });
    expect(pr.commits[1]!.committer_date).toBeNull();
  });

  it('listReviewComments returns more than 100 comments', async () => {
    const { fn } = fakeFetch((call) =>
      paged(call, 130, (i) => ({
        id: i,
        path: 'a.ts',
        line: 1,
        body: 'x',
        user: { login: 'dev' },
        created_at: '2026-01-01T00:00:00Z',
        html_url: 'https://github.com/o/r/pull/7#c',
      })),
    );
    const gh = new OctokitGitHubClient(TOKEN, { fetch: fn, retry: FAST_RETRY });
    expect(await gh.listReviewComments(REPO, 7)).toHaveLength(130);
  });

  it('stops at the upper bound and reports the truncation', async () => {
    const { fn, calls } = fakeFetch(bigPrHandler(1000));
    const truncated: unknown[] = [];
    const gh = new OctokitGitHubClient(TOKEN, {
      fetch: fn,
      retry: FAST_RETRY,
      maxListItems: 200,
      onTruncated: (info) => truncated.push(info),
    });
    const pr = await gh.getPullRequest(REPO, 7);
    expect(pr.files).toHaveLength(200);
    expect(calls.filter((c) => c.path.endsWith('/files'))).toHaveLength(2); // no page 3+
    expect(truncated).toEqual([
      expect.objectContaining({ resource: 'pull request files', limit: 200 }),
    ]);
  });

  it('wraps a GitHub failure in ExternalServiceError with the status and no token', async () => {
    const { fn } = fakeFetch(() => json({ message: 'Not Found' }, 404));
    const gh = new OctokitGitHubClient(TOKEN, { fetch: fn, retry: FAST_RETRY });
    const err = await gh.getIssue(REPO, 1).catch((e: unknown) => e);
    expect(err).toMatchObject({ code: 'external_service_error', statusCode: 502 });
    expect((err as Error).message).toMatch(/GitHub/);
    expect((err as Error).message).toMatch(/404/);
    expect(JSON.stringify(err) + (err as Error).message).not.toContain(TOKEN);
  });
});

const openAiCompletion = {
  id: 'c1',
  object: 'chat.completion',
  created: 0,
  model: 'gpt-4o-mini',
  choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: 'hi' } }],
  usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
};

const anthropicMessage = {
  id: 'm1',
  type: 'message',
  role: 'assistant',
  model: 'claude-3-5-haiku-latest',
  content: [{ type: 'text', text: 'hi' }],
  stop_reason: 'end_turn',
  stop_sequence: null,
  usage: { input_tokens: 3, output_tokens: 2 },
};

const providers = [
  {
    name: 'OpenAI',
    model: 'gpt-4o-mini',
    ok: openAiCompletion,
    make: (f: typeof fetch, timeoutMs?: number) =>
      new OpenAIProvider('not-a-real-key', { fetch: f, retry: FAST_RETRY, timeoutMs }),
  },
  {
    name: 'Anthropic',
    model: 'claude-3-5-haiku-latest',
    ok: anthropicMessage,
    make: (f: typeof fetch, timeoutMs?: number) =>
      new AnthropicProvider('not-a-real-key', { fetch: f, retry: FAST_RETRY, timeoutMs }),
  },
] as const;

describe.each(providers)('S-13 $name adapter', ({ model, ok, make }) => {
  const messages = [{ role: 'user' as const, content: 'hello' }];

  it('still completes through the SDK', async () => {
    const { fn, calls } = fakeFetch(() => json(ok));
    const res = await make(fn).complete({ model, messages });
    expect(res.text).toBe('hi');
    expect(res.tokensIn).toBe(3);
    expect(calls).toHaveLength(1);
  });

  it('a timed-out completion aborts the HTTP request', async () => {
    const { fn, calls } = fakeFetch(() => HANG);
    await expect(make(fn).complete({ model, messages, timeoutMs: 50 })).rejects.toThrow(
      /timed out/i,
    );
    expect(calls).toHaveLength(1);
    expect(calls[0]!.signal?.aborted).toBe(true);
  });

  it('listModels has a timeout', { timeout: 5_000 }, async () => {
    const { fn, calls } = fakeFetch(() => HANG);
    await expect(make(fn, 50).listModels()).rejects.toThrow(/timed out/i);
    expect(calls[0]!.signal?.aborted).toBe(true);
  });

  it('a failing completion is attempted by one retry layer only (at most 4 requests)', async () => {
    const { fn, calls } = fakeFetch(() => json({ error: { message: 'boom' } }, 500));
    await expect(make(fn).complete({ model, messages })).rejects.toThrow();
    expect(calls.length).toBeGreaterThan(1);
    expect(calls.length).toBeLessThanOrEqual(4);
  });
});
