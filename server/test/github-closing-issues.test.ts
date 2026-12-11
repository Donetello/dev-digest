import { describe, it, expect } from 'vitest';
import { OctokitGitHubClient } from '../src/adapters/github/octokit.js';

/**
 * Intent layer — GitHub's own "closing issues" link (GraphQL), and the REST
 * `linked_issue` that now follows closing keywords only. The real adapter runs
 * against an injected `fetch`: no network.
 */

interface Call {
  method: string;
  path: string;
  body: unknown;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function fakeFetch(handler: (call: Call) => Response) {
  const calls: Call[] = [];
  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    const call: Call = { method: (init?.method ?? 'GET').toUpperCase(), path: new URL(href).pathname, body };
    calls.push(call);
    return handler(call);
  }) as typeof fetch;
  return { fn, calls };
}

const FAST_RETRY = { baseDelayMs: 1, maxDelayMs: 2 };
const REPO = { owner: 'acme', name: 'api' };
const TOKEN = 'not-a-real-token';

const closingResponse = (nodes: unknown[]) => ({
  data: { repository: { pullRequest: { closingIssuesReferences: { nodes } } } },
});

describe('OctokitGitHubClient.closingIssueRefs', () => {
  it('posts the GraphQL query with owner/name/number and returns every node in order', async () => {
    const { fn, calls } = fakeFetch(() =>
      json(
        closingResponse([
          { number: 7, repository: { owner: { login: 'acme' }, name: 'api' } },
          { number: 12, repository: { owner: { login: 'other' }, name: 'lib' } },
        ]),
      ),
    );
    const gh = new OctokitGitHubClient(TOKEN, { fetch: fn, retry: FAST_RETRY });

    const refs = await gh.closingIssueRefs(REPO, 42);

    expect(refs).toEqual([
      { owner: 'acme', name: 'api', number: 7 },
      { owner: 'other', name: 'lib', number: 12 },
    ]);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe('POST');
    expect(calls[0]!.path).toBe('/graphql');
    expect(calls[0]!.body).toMatchObject({ variables: { owner: 'acme', name: 'api', number: 42 } });
    expect(JSON.stringify(calls[0]!.body)).toContain('closingIssuesReferences');
  });

  it('returns [] when the PR has no closing references or the payload is empty', async () => {
    const empty = fakeFetch(() => json(closingResponse([])));
    const gh = new OctokitGitHubClient(TOKEN, { fetch: empty.fn, retry: FAST_RETRY });
    expect(await gh.closingIssueRefs(REPO, 1)).toEqual([]);

    const missing = fakeFetch(() => json({ data: { repository: null } }));
    const gh2 = new OctokitGitHubClient(TOKEN, { fetch: missing.fn, retry: FAST_RETRY });
    expect(await gh2.closingIssueRefs(REPO, 1)).toEqual([]);
  }, 20_000);

  it('retries a 500 through the single retry layer, then fails with ExternalServiceError', async () => {
    const { fn, calls } = fakeFetch(() => json({ message: 'boom' }, 500));
    const gh = new OctokitGitHubClient(TOKEN, { fetch: fn, retry: FAST_RETRY });

    const err = await gh.closingIssueRefs(REPO, 1).catch((e: unknown) => e);

    expect(err).toMatchObject({ code: 'external_service_error', statusCode: 502 });
    expect(calls.length).toBeGreaterThan(1);
    expect(calls.length).toBeLessThanOrEqual(4);
    expect(JSON.stringify(err) + (err as Error).message).not.toContain(TOKEN);
    // Octokit's throttling plugin treats POST /graphql as a write and spaces
    // those by ~1s, so the retries of this test take seconds even with a fast backoff.
  }, 20_000);
});

describe('OctokitGitHubClient.getPullRequest linked issue', () => {
  const prPayload = (body: string) => ({
    number: 7,
    title: 't',
    user: { login: 'dev' },
    head: { ref: 'feat', sha: 'abc' },
    base: { ref: 'main' },
    additions: 1,
    deletions: 0,
    changed_files: 0,
    commits: 0,
    state: 'open',
    merged_at: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    body,
  });

  const handler = (body: string) => (call: Call): Response => {
    if (call.path.endsWith('/pulls/7')) return json(prPayload(body));
    if (call.path.endsWith('/pulls/7/files') || call.path.endsWith('/pulls/7/commits')) return json([]);
    const m = /\/issues\/(\d+)$/.exec(call.path);
    if (m) return json({ number: Number(m[1]), title: `Issue ${m[1]}`, body: 'b', state: 'open' });
    return json({ message: 'Not Found' }, 404);
  };

  it('a bare "#5" is not a ticket: no linked issue and no issue request', async () => {
    const { fn, calls } = fakeFetch(handler('see #5 for context'));
    const gh = new OctokitGitHubClient(TOKEN, { fetch: fn, retry: FAST_RETRY });

    const pr = await gh.getPullRequest(REPO, 7);

    expect(pr.linked_issue).toBeUndefined();
    expect(calls.some((c) => c.path.includes('/issues/'))).toBe(false);
  });

  it('"Fixes #6" fetches issue 6', async () => {
    const { fn, calls } = fakeFetch(handler('Fixes #6'));
    const gh = new OctokitGitHubClient(TOKEN, { fetch: fn, retry: FAST_RETRY });

    const pr = await gh.getPullRequest(REPO, 7);

    expect(pr.linked_issue).toMatchObject({ number: 6, title: 'Issue 6' });
    expect(calls.filter((c) => c.path.endsWith('/issues/6'))).toHaveLength(1);
  });
});
