import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { RunTrace } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const HANG = Symbol('stream did not end');

/** GET the SSE stream; resolves to the body, or HANG if it is still open after `ms`. */
async function streamOrHang(app: FastifyInstance, runId: string, ms: number): Promise<string | typeof HANG> {
  const res = app.inject({ method: 'GET', url: `/runs/${runId}/events` }).then((r) => r.body);
  const timer = new Promise<typeof HANG>((resolve) => setTimeout(() => resolve(HANG), ms));
  return Promise.race([res, timer]);
}

/** The RunEvent payloads carried by an SSE body. */
function events(body: string): Array<{ seq: number; kind: string; msg: string; runId: string }> {
  return body
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data: '))
    .map((line) => JSON.parse(line.slice('data: '.length)));
}

function traceWithLog(log: RunTrace['log']): RunTrace {
  return {
    config: { agent: 'A', model: 'm', source: 'local' },
    stats: { duration_ms: 1, tokens_in: 0, tokens_out: 0, cost_usd: null, findings: 0, grounding: '0/0 passed' },
    prompt_assembly: { system: '', user: '' },
    tool_calls: [],
    raw_output: '',
    memory_pulled: [],
    specs_read: [],
    log,
  } as RunTrace;
}

/**
 * S-04: `/runs/:id/events` for a run the in-memory RunBus knows nothing about
 * (server restarted since, bus retention expired, or the id never was a run).
 */
d('GET /runs/:id/events for runs not in memory (Testcontainers pg)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  let workspaceId: string;

  const insertRun = async (status: string): Promise<string> => {
    const [row] = await pg.handle.db
      .insert(t.agentRuns)
      .values({ workspaceId, status })
      .returning({ id: t.agentRuns.id });
    return row!.id;
  };

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('ends the stream for an id that never was a run, and keeps no bus state for it', async () => {
    const runId = randomUUID();
    const body = await streamOrHang(app, runId, 2000);
    expect(body).not.toBe(HANG);
    expect(events(body as string)).toEqual([]);
    expect(app.container.runBus.buffer(runId)).toEqual([]);
    expect(app.container.runBus.isTracked(runId)).toBe(false);
  });

  it('replays the persisted trace log of a finished run and ends', async () => {
    const runId = await insertRun('done');
    await pg.handle.db.insert(t.runTraces).values({
      runId,
      trace: traceWithLog([
        { t: '10:00:00', kind: 'info', msg: 'Loading PR diff' },
        { t: '10:00:01', kind: 'result', msg: 'Run complete; trace persisted' },
      ]),
    });
    const body = await streamOrHang(app, runId, 2000);
    expect(body).not.toBe(HANG);
    expect(events(body as string)).toEqual([
      { runId, seq: 1, kind: 'info', msg: 'Loading PR diff', t: '10:00:00' },
      { runId, seq: 2, kind: 'result', msg: 'Run complete; trace persisted', t: '10:00:01' },
    ]);
  });

  it('ends the stream for a terminal run that has no trace (e.g. reaped on boot)', async () => {
    const runId = await insertRun('failed');
    const body = await streamOrHang(app, runId, 2000);
    expect(body).not.toBe(HANG);
    expect(events(body as string)).toEqual([]);
  });

  it('keeps the stream open for a run that is running, and ends it when the bus completes', async () => {
    const runId = await insertRun('running');
    const res = app.inject({ method: 'GET', url: `/runs/${runId}/events` }).then((r) => r.body);
    const early = await Promise.race([res, new Promise<typeof HANG>((r) => setTimeout(() => r(HANG), 400))]);
    expect(early).toBe(HANG); // still open: nothing published, run not finished

    app.container.runBus.publish(runId, 'info', 'working');
    app.container.runBus.complete(runId);
    app.container.runBus.settle(runId);
    const body = await res;
    expect(events(body).map((e) => e.msg)).toEqual(['working']);
  });

  it('a subscriber arriving shortly after completion still gets the in-memory replay', async () => {
    const runId = await insertRun('done');
    app.container.runBus.publish(runId, 'info', 'from memory');
    app.container.runBus.complete(runId);
    const body = await streamOrHang(app, runId, 2000);
    expect(body).not.toBe(HANG);
    expect(events(body as string).map((e) => e.msg)).toEqual(['from memory']);
  });
});
