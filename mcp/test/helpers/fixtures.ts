import { ApiClient } from '../../src/api/client.js';
import { RefResolver } from '../../src/refs.js';
import type { ToolContext, ToolDeps } from '../../src/tools/types.js';
import { fakeApi, type FakeApi, type FakeReply, type FakeRoute } from './fake-api.js';

export const AGENT_ID = '55555555-5555-4555-8555-555555555555';
export const REPO_ID = '66666666-6666-4666-8666-666666666666';
export const PR_ID = '77777777-7777-4777-8777-777777777777';
export const RUN_ID = '88888888-8888-4888-8888-888888888888';

export const FAST_POLL = { firstMs: 1, factor: 1, maxMs: 1, maxConsecutiveErrors: 3 };

export const agent = (over: Record<string, unknown> = {}) => ({
  id: AGENT_ID,
  name: 'Security Reviewer',
  description: 'Finds security issues',
  provider: 'openai',
  model: 'gpt-x',
  enabled: true,
  system_prompt: 'TOP SECRET PROMPT',
  ...over,
});

export const finding = (i: number, over: Record<string, unknown> = {}) => ({
  id: `f${i}`,
  severity: i % 3 === 0 ? 'CRITICAL' : i % 3 === 1 ? 'WARNING' : 'SUGGESTION',
  category: 'bug',
  title: `Finding ${i}`,
  file: 'src/a.ts',
  start_line: i,
  end_line: i,
  rationale: `Rationale ${i}`,
  suggestion: `Suggestion ${i}`,
  confidence: 0.5,
  dismissed: false,
  ...over,
});

export function runBody(status: string, findings: unknown[] = [], over: Record<string, unknown> = {}): FakeReply {
  return {
    json: {
      run_id: RUN_ID,
      status,
      error: null,
      pr_id: PR_ID,
      pr_number: 14,
      repo_full_name: 'Donetello/pomrok',
      agent_id: AGENT_ID,
      agent_name: 'Security Reviewer',
      ran_at: '2026-01-01T00:00:00Z',
      duration_ms: 1000,
      review: status === 'done' ? { id: 'rv', verdict: 'request_changes', summary: 'Summary', score: 61, findings } : null,
      ...over,
    },
  };
}

export const caller = (i: number, over: Record<string, unknown> = {}) => ({
  name: 'handler',
  file: `src/api/public/index${i}.ts`,
  line: 23 + i,
  ...over,
});

/** A group of `GET /pulls/:id/blast` `downstream`. */
export const blastGroup = (symbol: string, callers: unknown[], over: Record<string, unknown> = {}) => ({
  symbol,
  callers,
  endpoints_affected: ['GET /api/public/items'],
  crons_affected: ['reset-rate-buckets (hourly)'],
  ...over,
});

/** The answer of `GET /pulls/:id/blast`. */
export function blastBody(over: Record<string, unknown> = {}): FakeReply {
  return {
    json: {
      changed_symbols: [{ name: 'rateLimit', file: 'src/lib/rate-limit.ts', kind: 'function' }],
      downstream: [blastGroup('rateLimit', [caller(0, { file: 'src/api/public/index.ts', line: 23 }), caller(1)])],
      summary: '1 changed symbol, 2 callers, 1 endpoint, 1 cron affected.',
      degraded: false,
      reason: null,
      stats: { symbols: 1, callers: 2, endpoints: 1, crons: 1 },
      indexed_sha: 'abc123',
      ...over,
    },
  };
}

/** The routes of a healthy API for run_agent_on_pr and get_blast_radius. */
export function happyRoutes(extra: Record<string, FakeRoute> = {}): Record<string, FakeRoute> {
  return {
    'GET /agents': { json: [agent()] },
    'GET /repos': { json: [{ id: REPO_ID, owner: 'Donetello', name: 'pomrok', full_name: 'Donetello/pomrok' }] },
    [`GET /repos/${REPO_ID}/pulls`]: { json: [{ id: PR_ID, number: 14, title: 'T' }] },
    [`GET /repos/${REPO_ID}/pulls/14`]: { json: { id: PR_ID, number: 14 } },
    [`GET /pulls/${PR_ID}`]: { json: { id: PR_ID } },
    [`GET /pulls/${PR_ID}/blast`]: blastBody(),
    [`POST /pulls/${PR_ID}/review`]: { json: { pr_id: PR_ID, runs: [{ run_id: RUN_ID, agent_id: AGENT_ID, agent_name: 'Security Reviewer' }] } },
    [`GET /runs/${RUN_ID}/result`]: runBody('done', [finding(1)]),
    [`POST /runs/${RUN_ID}/cancel`]: { json: { ok: true } },
    ...extra,
  };
}

export function makeDeps(routes: Record<string, FakeRoute>, over: Partial<ToolDeps> = {}): { deps: ToolDeps; api: FakeApi } {
  const api = fakeApi(routes);
  const client = new ApiClient({ apiUrl: 'http://127.0.0.1:3001', fetch: api.fetch });
  return {
    api,
    deps: { api: client, refs: new RefResolver(client), apiUrl: 'http://127.0.0.1:3001', runTimeoutMs: 600_000, poll: FAST_POLL, ...over },
  };
}

export function makeCtx(signal: AbortSignal = new AbortController().signal) {
  const progress: { progress: number; message: string }[] = [];
  const ctx: ToolContext = {
    signal,
    reportProgress: async (p, message) => {
      progress.push({ progress: p, message });
    },
  };
  return { ctx, progress };
}
