import { describe, expect, it } from 'vitest';
import { ApiClient } from '../src/api/client.js';
import { ApiError, describeApiError, isTransient, type ApiErrorKind } from '../src/api/errors.js';
import { fakeApi, type FakeRoute } from './helpers/fake-api.js';
import { blastBody } from './helpers/fixtures.js';

const URL_BASE = 'http://127.0.0.1:3001';
const ID = '11111111-1111-4111-8111-111111111111';

function client(routes: Record<string, FakeRoute>, timeoutMs?: number) {
  const api = fakeApi(routes);
  return { api, client: new ApiClient({ apiUrl: URL_BASE, fetch: api.fetch, timeoutMs }) };
}

async function failure(p: Promise<unknown>): Promise<ApiError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof ApiError) return e;
    throw e;
  }
  throw new Error('expected ApiError');
}

describe('ApiClient', () => {
  it('lists agents without system_prompt and drops extra fields', async () => {
    const { client: c, api } = client({
      'GET /agents': {
        json: [{ id: 'a1', name: 'Sec', description: 'd', provider: 'openai', model: 'm', enabled: true, system_prompt: 'SECRET', version: 3 }],
      },
    });
    const agents = await c.listAgents();
    expect(agents).toEqual([{ id: 'a1', name: 'Sec', description: 'd', provider: 'openai', model: 'm', enabled: true }]);
    expect(api.log()).toEqual(['GET /agents']);
  });

  it('lists repos and pulls', async () => {
    const { client: c, api } = client({
      'GET /repos': { json: [{ id: ID, owner: 'a', name: 'b', full_name: 'a/b', clone_path: '/x' }] },
      [`GET /repos/${ID}/pulls`]: { json: [{ id: ID, number: 3, title: 't', author: 'z' }] },
    });
    expect(await c.listRepos()).toEqual([{ id: ID, owner: 'a', name: 'b', full_name: 'a/b' }]);
    expect(await c.listPulls(ID)).toEqual([{ id: ID, number: 3, title: 't' }]);
    expect(api.log()).toEqual(['GET /repos', `GET /repos/${ID}/pulls`]);
  });

  it('preparePull tolerates a big body of any shape', async () => {
    const { client: c } = client({ [`GET /pulls/${ID}`]: { json: { anything: ['x'.repeat(100000)] } } });
    await expect(c.preparePull(ID)).resolves.toBeUndefined();
  });

  it('findPull reads GET /repos/:id/pulls/:number and drops extra fields', async () => {
    const { client: c, api } = client({ [`GET /repos/${ID}/pulls/14`]: { json: { id: ID, number: 14, title: 't' } } });
    expect(await c.findPull(ID, 14)).toEqual({ id: ID, number: 14 });
    expect(api.log()).toEqual([`GET /repos/${ID}/pulls/14`]);
  });

  it.each([0, -1, 1.5, Number.NaN])('findPull rejects the number %s without calling fetch', async (n) => {
    const { client: c, api } = client({});
    const err = await failure(c.findPull(ID, n));
    expect(err.kind).toBe('bad_request');
    expect(api.calls).toHaveLength(0);
  });

  it('getBlast parses the body and rejects one of the wrong shape as bad_response', async () => {
    const ok = client({ [`GET /pulls/${ID}/blast`]: { ...blastBody(), json: { ...(blastBody().json as object), extra: 1 } } });
    const view = await ok.client.getBlast(ID);
    expect(view.stats).toEqual({ symbols: 1, callers: 2, endpoints: 1, crons: 1 });
    expect(view.indexed_sha).toBe('abc123');
    expect(ok.api.log()).toEqual([`GET /pulls/${ID}/blast`]);

    const bad = client({ [`GET /pulls/${ID}/blast`]: { json: { summary: 's' } } });
    expect((await failure(bad.client.getBlast(ID))).kind).toBe('bad_response');
  });

  it('startReview posts {"agentId"} with a content-type', async () => {
    const { client: c, api } = client({
      [`POST /pulls/${ID}/review`]: { json: { pr_id: ID, runs: [{ run_id: 'r1', agent_id: 'a1', agent_name: 'Sec' }] } },
    });
    const res = await c.startReview(ID, 'a1');
    expect(res.runs[0]?.run_id).toBe('r1');
    expect(api.calls[0]?.body).toBe('{"agentId":"a1"}');
    expect(api.calls[0]?.headers['content-type']).toBe('application/json');
  });

  it('cancelRun posts without a body and without content-type', async () => {
    const { client: c, api } = client({ [`POST /runs/${ID}/cancel`]: { json: { ok: true } } });
    await c.cancelRun(ID);
    expect(api.calls[0]?.method).toBe('POST');
    expect(api.calls[0]?.body).toBeUndefined();
    expect(api.calls[0]?.headers['content-type']).toBeUndefined();
  });

  it('getRunResult and listConventions parse their shapes', async () => {
    const { client: c } = client({
      [`GET /runs/${ID}/result`]: {
        json: {
          run_id: ID, status: 'running', error: null, pr_id: null, pr_number: null, repo_full_name: null,
          agent_id: null, agent_name: null, ran_at: 'x', duration_ms: null, review: null, extra: 1,
        },
      },
      [`GET /repos/${ID}/conventions`]: {
        json: {
          candidates: [{ id: 'c', rule: 'r', category: null, evidence_path: 'p', evidence_start_line: 1, evidence_end_line: 2, confidence: 0.5, accepted: true, rejected: false, evidence_snippet: 's' }],
          last_scan_at: null,
        },
      },
    });
    expect((await c.getRunResult(ID)).status).toBe('running');
    expect((await c.listConventions(ID)).candidates).toHaveLength(1);
  });

  it('never sends an Origin header', async () => {
    const { client: c, api } = client({ 'GET /agents': { json: [] }, 'GET /repos': { json: [] } });
    await c.listAgents();
    await c.listRepos();
    expect(api.calls.every((x) => x.headers['origin'] === undefined && x.headers['accept'] === 'application/json')).toBe(true);
  });

  it('maps a rejected fetch to unreachable with the exact text', async () => {
    const { client: c } = client({ 'GET /agents': { reject: new Error('ECONNREFUSED') } });
    const err = await failure(c.listAgents());
    expect(err.kind).toBe('unreachable');
    expect(describeApiError(err, URL_BASE)).toBe(`DevDigest API unreachable at ${URL_BASE}; start it with ./scripts/dev.sh, then retry.`);
  });

  it('maps 429 with retry-after 42', async () => {
    const { client: c } = client({
      [`POST /pulls/${ID}/review`]: { status: 429, headers: { 'retry-after': '42' }, json: { error: { code: 'rate_limited', message: 'slow' } } },
    });
    const err = await failure(c.startReview(ID, 'a'));
    expect(err.kind).toBe('rate_limited');
    expect(describeApiError(err, URL_BASE)).toContain('Wait 42 s, then retry.');
  });

  it('maps 404 to not_found keeping the server message', async () => {
    const { client: c } = client({ [`GET /runs/${ID}/result`]: { status: 404, json: { error: { code: 'not_found', message: 'Run not found' } } } });
    const err = await failure(c.getRunResult(ID));
    expect(err.kind).toBe('not_found');
    expect(describeApiError(err, URL_BASE)).toBe('Run not found');
  });

  it('maps 500 to server_error and a 403 forbidden_host', async () => {
    const { client: c } = client({
      'GET /agents': { status: 500, json: { error: { code: 'internal', message: 'x' } } },
      'GET /repos': { status: 403, json: { error: { code: 'forbidden_host', message: 'x' } } },
    });
    expect((await failure(c.listAgents())).kind).toBe('server_error');
    expect((await failure(c.listRepos())).kind).toBe('forbidden_host');
  });

  it('maps a body of the wrong shape to bad_response', async () => {
    const { client: c } = client({ 'GET /agents': { json: { not: 'a list' } } });
    const err = await failure(c.listAgents());
    expect(err.kind).toBe('bad_response');
    expect(describeApiError(err, URL_BASE)).toContain('GET /agents');
  });

  it('rejects a non-UUID path parameter without calling fetch', async () => {
    const { client: c, api } = client({});
    const err = await failure(c.getRunResult('../x'));
    expect(err.kind).toBe('bad_request');
    expect(api.calls).toHaveLength(0);
  });

  it('maps a timeout', async () => {
    const { client: c } = client({ 'GET /agents': { hang: true } }, 20);
    const err = await failure(c.listAgents());
    expect(err.kind).toBe('timeout');
  });
});

describe('isTransient', () => {
  const detail = { method: 'GET', path: '/x' };
  it.each<[ApiErrorKind, boolean]>([
    ['unreachable', true],
    ['timeout', true],
    ['rate_limited', true],
    ['server_error', true],
    ['not_found', false],
    ['bad_request', false],
    ['bad_response', false],
    ['forbidden_host', false],
  ])('%s -> %s', (kind, expected) => {
    expect(isTransient(new ApiError(kind, 'm', detail))).toBe(expected);
  });
});
