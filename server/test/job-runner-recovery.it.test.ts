import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { JobRunner, JOB_INTERRUPTED_ERROR } from '../src/platform/jobs.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

/**
 * S-05: the job queue is in memory, so `jobs` rows left `queued`/`running` by a
 * process that died are never run. On boot they must stop claiming to be alive.
 */
d('JobRunner against real Postgres (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;

  const insertJob = async (status: 'queued' | 'running' | 'done' | 'failed'): Promise<string> => {
    const [row] = await pg.handle.db
      .insert(t.jobs)
      .values({ workspaceId, kind: 'clone', payload: {}, status })
      .returning({ id: t.jobs.id });
    return row!.id;
  };
  const job = async (id: string) => (await pg.handle.db.select().from(t.jobs).where(eq(t.jobs.id, id)))[0]!;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  it('boot fails jobs left queued/running by a dead process and leaves finished ones alone', async () => {
    const running = await insertJob('running');
    const queued = await insertJob('queued');
    const done = await insertJob('done');
    const failed = await insertJob('failed');

    const app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
    });
    await app.close();

    for (const id of [running, queued]) {
      const row = await job(id);
      expect(row.status).toBe('failed');
      expect(row.error).toBe(JOB_INTERRUPTED_ERROR);
      expect(row.finishedAt).toBeInstanceOf(Date);
    }
    expect((await job(done)).status).toBe('done');
    const failedRow = await job(failed);
    expect(failedRow.status).toBe('failed');
    expect(failedRow.error).toBeNull();
  });

  it('persists status and the attempt count through a retry (real rows)', async () => {
    const jobs = new JobRunner(pg.handle.db, { retries: 2, retryBaseDelayMs: 1 });
    let calls = 0;
    jobs.register('flaky', async () => {
      calls++;
      if (calls === 1) throw Object.assign(new Error('upstream 503'), { status: 503 });
    });
    const enqueued = await jobs.enqueue(workspaceId, 'flaky', { n: 1 });
    await enqueued.done;
    const row = await job(enqueued.id);
    expect(row.status).toBe('done');
    expect(row.attempts).toBe(2);
    expect(row.startedAt).toBeInstanceOf(Date);
    expect(row.finishedAt).toBeInstanceOf(Date);
  });
});
