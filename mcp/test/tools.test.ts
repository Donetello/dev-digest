import { describe, expect, it } from 'vitest';
import { TOOL_DEFS } from '../src/tools/definitions.js';
import { getBlastRadius } from '../src/tools/get-blast-radius.js';
import { getConventions } from '../src/tools/get-conventions.js';
import { getFindings } from '../src/tools/get-findings.js';
import { listAgents } from '../src/tools/list-agents.js';
import { runAgentOnPr } from '../src/tools/run-agent-on-pr.js';
import { agent, AGENT_ID, blastBody, blastGroup, caller, finding, happyRoutes, makeCtx, makeDeps, PR_ID, REPO_ID, RUN_ID, runBody } from './helpers/fixtures.js';

const INPUT = { repo: 'Donetello/pomrok', pr: 14, agent: AGENT_ID };
const RESULT_KEY = `GET /runs/${RUN_ID}/result`;
const REVIEW_KEY = `POST /pulls/${PR_ID}/review`;
const CANCEL_KEY = `POST /runs/${RUN_ID}/cancel`;

describe('list_agents', () => {
  it('lists id, name, enabled and model without the system prompt', async () => {
    const { deps } = makeDeps({
      'GET /agents': {
        json: [agent(), agent({ id: 'b', name: 'Perf', enabled: false }), agent({ id: 'c', name: 'Style' })],
      },
    });
    const r = await listAgents(deps);
    expect(r.isError).toBeUndefined();
    expect(r.text).toContain('3 agents (2 enabled):');
    expect(r.text).toContain(`id ${AGENT_ID}`);
    expect(r.text).toContain('Security Reviewer');
    expect(r.text).toContain('disabled');
    expect(r.text).toContain('openai/gpt-x');
    expect(r.text).not.toContain('TOP SECRET');
  });

  it('gives a hint, not an error, for zero agents', async () => {
    const { deps } = makeDeps({ 'GET /agents': { json: [] } });
    const r = await listAgents(deps);
    expect(r.isError).toBeUndefined();
    expect(r.text).toContain('create one in the DevDigest UI');
  });
});

describe('run_agent_on_pr', () => {
  it('waits and returns findings (the call sequence of AC4)', async () => {
    const findings = Array.from({ length: 12 }, (_, i) => finding(i + 1));
    const { deps, api } = makeDeps(
      happyRoutes({ [RESULT_KEY]: (n) => (n < 3 ? runBody('running') : runBody('done', findings)) }),
    );
    const { ctx, progress } = makeCtx();

    const r = await runAgentOnPr(deps, INPUT, ctx);

    expect(r.isError).toBeUndefined();
    expect(api.log().slice(0, 6)).toEqual([
      'GET /agents',
      'GET /repos',
      `GET /repos/${REPO_ID}/pulls`,
      `GET /pulls/${PR_ID}`,
      REVIEW_KEY,
      RESULT_KEY,
    ]);
    expect(api.calls.find((c) => c.method === 'POST')?.body).toBe(JSON.stringify({ agentId: AGENT_ID }));
    expect(r.structured?.status).toBe('done');
    expect((r.structured?.findings as unknown[]).length).toBeLessThanOrEqual(10);
    expect(r.text.length).toBeLessThanOrEqual(4000);
    expect(JSON.parse(r.text)).toEqual(r.structured);
    expect(progress.length).toBeGreaterThanOrEqual(2);
    expect(progress.map((p) => p.progress)).toEqual([...progress.map((p) => p.progress)].sort((a, b) => a - b));
    expect(new Set(progress.map((p) => p.progress)).size).toBe(progress.length);
  });

  it('timeout: returns isError with run_id and get_findings, without cancelling', async () => {
    const { deps, api } = makeDeps(happyRoutes({ [RESULT_KEY]: runBody('running') }), { runTimeoutMs: 50 });
    const r = await runAgentOnPr(deps, INPUT, makeCtx().ctx);
    expect(r.isError).toBe(true);
    expect(r.text).toContain(`run_id=${RUN_ID}`);
    expect(r.text).toContain('get_findings');
    expect(api.log()).not.toContain(CANCEL_KEY);
  });

  it('client abort: cancels the run exactly once', async () => {
    const ac = new AbortController();
    const { deps, api } = makeDeps(
      happyRoutes({
        [RESULT_KEY]: () => {
          queueMicrotask(() => ac.abort());
          return runBody('running');
        },
      }),
      { poll: { firstMs: 10, factor: 1, maxMs: 10, maxConsecutiveErrors: 3 } },
    );
    const r = await runAgentOnPr(deps, INPUT, makeCtx(ac.signal).ctx);
    expect(r.isError).toBe(true);
    expect(r.text).toContain('Cancelled by the client');
    expect(api.count(CANCEL_KEY)).toBe(1);
  });

  it('failed with an error text, cancelled and unknown are isError with a next step', async () => {
    const failed = await runAgentOnPr(
      makeDeps(happyRoutes({ [RESULT_KEY]: runBody('failed', [], { error: 'no model key' }) })).deps,
      INPUT,
      makeCtx().ctx,
    );
    expect(failed.isError).toBe(true);
    expect(failed.text).toContain('failed: no model key');
    expect(failed.text).toContain('run_agent_on_pr again');

    const cancelled = await runAgentOnPr(makeDeps(happyRoutes({ [RESULT_KEY]: runBody('cancelled') })).deps, INPUT, makeCtx().ctx);
    expect(cancelled.isError).toBe(true);
    expect(cancelled.text).toContain('was cancelled');

    const unknown = await runAgentOnPr(makeDeps(happyRoutes({ [RESULT_KEY]: runBody('unknown') })).deps, INPUT, makeCtx().ctx);
    expect(unknown.isError).toBe(true);
    expect(unknown.text).toContain('open the PR in the DevDigest UI');
  });
});

describe('get_findings', () => {
  const findings = [
    finding(1, { severity: 'CRITICAL' }),
    finding(2, { severity: 'WARNING' }),
    finding(3, { severity: 'SUGGESTION' }),
    finding(4, { severity: 'WARNING', dismissed: true }),
  ];

  it('is concise by default and hides dismissed findings with a count', async () => {
    const { deps } = makeDeps({ [RESULT_KEY]: runBody('done', findings) });
    const r = await getFindings(deps, { run_id: RUN_ID });
    expect(r.isError).toBeUndefined();
    expect(r.structured?.dismissed_hidden).toBe(1);
    expect(r.structured?.total_findings).toBe(3);
    expect(r.text).not.toContain('rationale');
  });

  it('detailed adds rationale', async () => {
    const { deps } = makeDeps({ [RESULT_KEY]: runBody('done', findings) });
    const r = await getFindings(deps, { run_id: RUN_ID, response_format: 'detailed' });
    expect(r.text).toContain('"rationale":"Rationale 1"');
  });

  it('min_severity CRITICAL keeps only critical', async () => {
    const { deps } = makeDeps({ [RESULT_KEY]: runBody('done', findings) });
    const r = await getFindings(deps, { run_id: RUN_ID, min_severity: 'CRITICAL' });
    expect((r.structured?.findings as { severity: string }[]).map((f) => f.severity)).toEqual(['CRITICAL']);
  });

  it('a running run is not an error and asks to retry in 30 s', async () => {
    const { deps } = makeDeps({ [RESULT_KEY]: runBody('running') });
    const r = await getFindings(deps, { run_id: RUN_ID });
    expect(r.isError).toBeUndefined();
    expect(r.structured?.retry_after_seconds).toBe(30);
  });

  it('works with a fresh api/refs pair (no session state)', async () => {
    const first = await getFindings(makeDeps({ [RESULT_KEY]: runBody('done', findings) }).deps, { run_id: RUN_ID });
    const second = await getFindings(makeDeps({ [RESULT_KEY]: runBody('done', findings) }).deps, { run_id: RUN_ID });
    expect(second.text).toBe(first.text);
  });
});

describe('get_conventions', () => {
  const cand = (id: string, over: Record<string, unknown>) => ({
    id,
    rule: `Rule ${id}`,
    category: 'naming',
    evidence_path: 'src/x.ts',
    evidence_start_line: 3,
    evidence_end_line: 5,
    confidence: 0.9,
    accepted: false,
    rejected: false,
    ...over,
  });
  const routes = (candidates: unknown[]) => ({
    ...happyRoutes(),
    [`GET /repos/${REPO_ID}/conventions`]: { json: { candidates, last_scan_at: '2026-02-03T10:00:00Z' } },
  });

  it('shows only accepted by default; rejected never', async () => {
    const { deps } = makeDeps(routes([cand('a', { accepted: true }), cand('p', {}), cand('r', { rejected: true })]));
    const r = await getConventions(deps, { repo: 'Donetello/pomrok' });
    expect(r.text).toContain('Rule a');
    expect(r.text).toContain('src/x.ts:3-5');
    expect(r.text).not.toContain('Rule p');
    expect(r.text).not.toContain('Rule r');
  });

  it('status all adds pending with a prefix', async () => {
    const { deps } = makeDeps(routes([cand('a', { accepted: true }), cand('p', {}), cand('r', { rejected: true })]));
    const r = await getConventions(deps, { repo: 'Donetello/pomrok', status: 'all' });
    expect(r.text).toContain('(pending) [naming] Rule p');
    expect(r.text).not.toContain('Rule r');
  });

  it('truncates 20 long rules to 4000 characters on whole lines with a note', async () => {
    const many = Array.from({ length: 20 }, (_, i) => cand(`${i}`, { accepted: true, rule: `${i} ${'w'.repeat(500)}` }));
    const r = (await getConventions(makeDeps(routes(many)).deps, { repo: 'Donetello/pomrok' })).text;
    expect(r.length).toBeLessThanOrEqual(4000);
    expect(r).toContain('Output truncated: showing');
  });

  it('strips control characters from rules', async () => {
    const { deps } = makeDeps(routes([cand('a', { accepted: true, rule: 'Use\u001b[31m x\u0000y' })]));
    const r = await getConventions(deps, { repo: 'Donetello/pomrok' });
    expect(r.text).not.toMatch(/[\u0000\u001b]/);
  });

  it('hints when nothing was extracted or only pending exist', async () => {
    const none = await getConventions(makeDeps(routes([])).deps, { repo: 'Donetello/pomrok' });
    expect(none.isError).toBeUndefined();
    expect(none.text).toContain('No conventions extracted yet');
    const pending = await getConventions(makeDeps(routes([cand('p', {})])).deps, { repo: 'Donetello/pomrok' });
    expect(pending.text).toContain('status "all"');
  });
});

describe('get_blast_radius', () => {
  const BLAST_INPUT = { repo: 'Donetello/pomrok', pr: 14 };
  const BLAST_KEY = `GET /pulls/${PR_ID}/blast`;

  it('reads only the stored PR and the blast: exactly three GETs, never the syncing endpoints', async () => {
    const { deps, api } = makeDeps(happyRoutes());
    const r = await getBlastRadius(deps, BLAST_INPUT);
    expect(r.isError).toBeUndefined();
    expect(api.log()).toEqual(['GET /repos', `GET /repos/${REPO_ID}/pulls/14`, BLAST_KEY]);
    expect(r.text.split('\n')[0]).toBe('Blast radius of Donetello/pomrok#14: 1 changed symbol, 2 callers, 1 endpoint, 1 cron affected.');
    expect(r.text).toContain('rateLimit - 2 callers');
    expect(r.text).toContain('<- src/api/public/index.ts:23 (handler)');
    expect(r.text).toContain('endpoints: GET /api/public/items');
    expect(r.text).toContain('crons: reset-rate-buckets (hourly)');
    expect(r.text).not.toContain('Index incomplete');
  });

  it('adds a degradation line with the reason and keeps the data', async () => {
    const { deps } = makeDeps(happyRoutes({ [BLAST_KEY]: blastBody({ degraded: true, reason: 'index_partial' }) }));
    const r = await getBlastRadius(deps, BLAST_INPUT);
    expect(r.isError).toBeUndefined();
    expect(r.text.split('\n')[1]).toBe(
      'Index incomplete (index_partial): results may miss callers; resync the repository in the DevDigest UI.',
    );
    expect(r.text).toContain('rateLimit - 2 callers');
  });

  it('says "1 caller" (singular) for a symbol with one caller', async () => {
    const { deps } = makeDeps(
      happyRoutes({ [BLAST_KEY]: blastBody({ downstream: [blastGroup('bucketKey', [caller(0)])] }) }),
    );
    const r = await getBlastRadius(deps, BLAST_INPUT);
    expect(r.text).toContain('bucketKey - 1 caller\n');
  });

  it('no_pr_files is not an error and names the next step', async () => {
    const { deps } = makeDeps(
      happyRoutes({ [BLAST_KEY]: blastBody({ degraded: true, reason: 'no_pr_files', downstream: [], changed_symbols: [] }) }),
    );
    const r = await getBlastRadius(deps, BLAST_INPUT);
    expect(r.isError).toBeUndefined();
    expect(r.text).toContain("has not stored this PR's changed files yet");
    expect(r.text).toContain('call get_blast_radius again');
  });

  it('empty downstream gives the summary only', async () => {
    const { deps } = makeDeps(
      happyRoutes({ [BLAST_KEY]: blastBody({ downstream: [], summary: '1 changed symbol, 0 callers, 0 endpoints, 0 crons affected.' }) }),
    );
    const r = await getBlastRadius(deps, BLAST_INPUT);
    expect(r.isError).toBeUndefined();
    expect(r.text).toBe('Blast radius of Donetello/pomrok#14: 1 changed symbol, 0 callers, 0 endpoints, 0 crons affected.');
  });

  it('unknown PR (404 from the lookup) says to open it in the UI or run_agent_on_pr', async () => {
    const { deps, api } = makeDeps(happyRoutes());
    const r = await getBlastRadius(deps, { ...BLAST_INPUT, pr: 999 });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('PR #999 of Donetello/pomrok is not known to DevDigest yet');
    expect(r.text).toContain('call get_blast_radius again');
    expect(api.log()).toEqual(['GET /repos', `GET /repos/${REPO_ID}/pulls/999`]);
  });

  it('unknown repository lists known ones and stops after GET /repos', async () => {
    const { deps, api } = makeDeps(happyRoutes());
    const r = await getBlastRadius(deps, { repo: 'acme/none', pr: 14 });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('Known repositories:');
    expect(api.log()).toEqual(['GET /repos']);
  });

  it('malformed repo: no network', async () => {
    const { deps, api } = makeDeps(happyRoutes());
    const r = await getBlastRadius(deps, { repo: 'pomrok', pr: 14 });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('"owner/name"');
    expect(api.calls).toHaveLength(0);
  });

  it('strips control characters from repository-derived names', async () => {
    const dirty = blastGroup('sym\u001b[31m\u0000bol', [caller(0, { file: 'src/a\u0007\u0000.ts', name: 'h\u001b[0mx' })], {
      endpoints_affected: ['GET /a\u0000b'],
    });
    const { deps } = makeDeps(happyRoutes({ [BLAST_KEY]: blastBody({ downstream: [dirty] }) }));
    const r = await getBlastRadius(deps, BLAST_INPUT);
    expect(r.text).not.toMatch(/[\u0000\u0007\u001b]/);
    expect(r.text).toContain('src/a');
  });

  it('keeps 20 groups x 20 callers within 4000 characters on whole lines with a note', async () => {
    const groups = Array.from({ length: 20 }, (_, g) =>
      blastGroup(`symbol${g}`, Array.from({ length: 20 }, (_, i) => caller(i, { file: `src/${'d'.repeat(60)}/file${g}-${i}.ts` }))),
    );
    const { deps } = makeDeps(happyRoutes({ [BLAST_KEY]: blastBody({ downstream: groups }) }));
    const r = await getBlastRadius(deps, BLAST_INPUT);
    expect(r.text.length).toBeLessThanOrEqual(4000);
    expect(r.text).toMatch(/Output truncated: showing \d+ of \d+ lines\.$/);
  });

  it('API down points to ./scripts/dev.sh', async () => {
    const { deps } = makeDeps({ 'GET /repos': { reject: new Error('ECONNREFUSED') } });
    const r = await getBlastRadius(deps, BLAST_INPUT);
    expect(r.isError).toBe(true);
    expect(r.text).toContain('./scripts/dev.sh');
  });
});

describe('error table', () => {
  it('run_agent_on_pr: malformed repo, no network', async () => {
    const { deps, api } = makeDeps(happyRoutes());
    const r = await runAgentOnPr(deps, { ...INPUT, repo: 'pomrok' }, makeCtx().ctx);
    expect(r.isError).toBe(true);
    expect(r.text).toContain('"owner/name"');
    expect(r.text).toContain('Donetello/pomrok');
    expect(api.calls).toHaveLength(0);
  });

  it('run_agent_on_pr: unknown agent id, only GET /agents', async () => {
    const { deps, api } = makeDeps(happyRoutes());
    const r = await runAgentOnPr(deps, { ...INPUT, agent: 'x' }, makeCtx().ctx);
    expect(r.text).toBe("agent 'x' not found; call list_agents for valid ids.");
    expect(api.log()).toEqual(['GET /agents']);
  });

  it('run_agent_on_pr: agent given by name names the id', async () => {
    const { deps, api } = makeDeps(happyRoutes());
    const r = await runAgentOnPr(deps, { ...INPUT, agent: 'security reviewer' }, makeCtx().ctx);
    expect(r.isError).toBe(true);
    expect(r.text).toContain('is a name, not an id');
    expect(r.text).toContain(`agent='${AGENT_ID}'`);
    expect(api.log()).toEqual(['GET /agents']);
  });

  it('run_agent_on_pr: repo not added', async () => {
    const { deps } = makeDeps(happyRoutes());
    const r = await runAgentOnPr(deps, { ...INPUT, repo: 'acme/none' }, makeCtx().ctx);
    expect(r.text).toContain('Known repositories:');
    expect(r.text).toContain('DevDigest UI');
  });

  it('run_agent_on_pr: PR missing', async () => {
    const { deps } = makeDeps(happyRoutes());
    const r = await runAgentOnPr(deps, { ...INPUT, pr: 999 }, makeCtx().ctx);
    expect(r.text).toContain('PR #999 not found');
    expect(r.text).toContain('check the number');
  });

  it('run_agent_on_pr: 429 on start', async () => {
    const { deps } = makeDeps(
      happyRoutes({ [REVIEW_KEY]: { status: 429, headers: { 'retry-after': '30' }, json: { error: { code: 'rate_limited', message: 'x' } } } }),
    );
    const r = await runAgentOnPr(deps, INPUT, makeCtx().ctx);
    expect(r.isError).toBe(true);
    expect(r.text).toContain('rate limit');
    expect(r.text).toContain('Wait 30 s');
  });

  it('run_agent_on_pr: 404 on start suggests list_agents', async () => {
    const { deps } = makeDeps(happyRoutes({ [REVIEW_KEY]: { status: 404, json: { error: { code: 'not_found', message: 'Agent not found' } } } }));
    const r = await runAgentOnPr(deps, INPUT, makeCtx().ctx);
    expect(r.text).toBe('Agent not found. Call list_agents and check repo/pr, then retry.');
  });

  it('get_findings: not a UUID and unknown run name run_agent_on_pr', async () => {
    const bad = await getFindings(makeDeps({}).deps, { run_id: 'abc' });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain('run_agent_on_pr');
    const missing = await getFindings(
      makeDeps({ [RESULT_KEY]: { status: 404, json: { error: { code: 'not_found', message: 'Run not found' } } } }).deps,
      { run_id: RUN_ID },
    );
    expect(missing.isError).toBe(true);
    expect(missing.text).toContain('run_agent_on_pr');
  });

  it('every network tool points to ./scripts/dev.sh when the API is down', async () => {
    const down = { reject: new Error('ECONNREFUSED') };
    const routes = { 'GET /agents': down, 'GET /repos': down, [RESULT_KEY]: down };
    const calls = [
      listAgents(makeDeps(routes).deps),
      runAgentOnPr(makeDeps(routes).deps, INPUT, makeCtx().ctx),
      getFindings(makeDeps(routes).deps, { run_id: RUN_ID }),
      getConventions(makeDeps(routes).deps, { repo: 'Donetello/pomrok' }),
    ];
    for (const r of await Promise.all(calls)) {
      expect(r.isError).toBe(true);
      expect(r.text).toContain('./scripts/dev.sh');
    }
  });

  it('get_conventions: repo not added lists known repositories', async () => {
    const r = await getConventions(makeDeps(happyRoutes()).deps, { repo: 'acme/none' });
    expect(r.text).toContain('Known repositories:');
  });

  it('get_blast_radius: API down points to ./scripts/dev.sh too', async () => {
    const down = { reject: new Error('ECONNREFUSED') };
    const r = await getBlastRadius(makeDeps({ 'GET /repos': down }).deps, { repo: 'Donetello/pomrok', pr: 14 });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('./scripts/dev.sh');
  });
});

describe('read tools only GET', () => {
  it('list_agents, get_findings, get_conventions and get_blast_radius send only GET and never call the syncing PR endpoints', async () => {
    const { deps, api } = makeDeps({
      ...happyRoutes(),
      [`GET /repos/${REPO_ID}/conventions`]: { json: { candidates: [], last_scan_at: null } },
    });
    await listAgents(deps);
    await getFindings(deps, { run_id: RUN_ID });
    await getConventions(deps, { repo: 'Donetello/pomrok' });
    const blast = TOOL_DEFS.find((d) => d.name === 'get_blast_radius')!;
    const res = await blast.run(deps, { repo: 'Donetello/pomrok', pr: 14 }, makeCtx().ctx);
    expect(res.isError).toBeUndefined();
    expect(api.calls.every((c) => c.method === 'GET')).toBe(true);
    expect(api.log()).not.toContain(`GET /repos/${REPO_ID}/pulls`);
    expect(api.log()).not.toContain(`GET /pulls/${PR_ID}`);
    expect(api.log()).toContain(`GET /pulls/${PR_ID}/blast`);
  });
});
