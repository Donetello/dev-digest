/**
 * Time limits of the repo-intel jobs, on the real JobRunner with its default
 * limit. A full index of a ~5,000-file repository (strapi/strapi) takes
 * 80-120 s, so the shared 120 s used to fail it at random. Refresh and resync
 * run the same full index when the indexer version moved or the diff is large.
 *
 * Hermetic: fake clock, the `jobs` table is a no-op, the index itself hangs.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { Container } from '../src/container.js';
import type { Db } from '../src/db/client.js';
import { JobRunner } from '../src/platform/jobs.js';
import { INDEX_JOB_KIND, REFRESH_JOB_KIND, RESYNC_JOB_KIND } from '../src/modules/_shared/job-kinds.js';
import { CLONE_JOB_KIND } from '../src/modules/repos/constants.js';
import { RepoService } from '../src/modules/repos/service.js';
import { RepoIntelService } from '../src/modules/repo-intel/service.js';

const SHARED_LIMIT_MS = 120_000;
const hang = () => new Promise<never>(() => undefined);

const noopDb = {
  insert: () => ({ values: () => ({ returning: async () => [{ id: 'job-1' }] }) }),
  update: () => ({ set: () => ({ where: async () => undefined }) }),
} as unknown as Db;

/** The real registrations of both modules; every handler body never finishes. */
function runnerWithHangingHandlers(): JobRunner {
  const jobs = new JobRunner(noopDb);
  const container = { db: noopDb, jobs } as unknown as Container;
  const intel = new RepoIntelService(container);
  vi.spyOn(intel, 'indexRepo').mockImplementation(hang);
  vi.spyOn(intel, 'refreshIndex').mockImplementation(hang);
  vi.spyOn(intel, 'resyncRepo').mockImplementation(hang);
  intel.registerIndexJobHandlers();
  const repos = new RepoService(container);
  vi.spyOn(repos, 'runCloneJob').mockImplementation(hang);
  repos.registerCloneJobHandler();
  return jobs;
}

/** Starts a job and reports how it stands whenever asked. */
async function start(kind: string): Promise<() => string> {
  let outcome = 'running';
  const job = await runnerWithHangingHandlers().enqueue('ws', kind, {});
  job.done.then(
    () => (outcome = 'done'),
    (err: Error) => (outcome = err.message),
  );
  return () => outcome;
}

describe('repo-intel job time limits', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each([INDEX_JOB_KIND, REFRESH_JOB_KIND, RESYNC_JOB_KIND])(
    '%s outlives the shared limit, but not forever',
    async (kind) => {
      const outcome = await start(kind);
      await vi.advanceTimersByTimeAsync(3 * SHARED_LIMIT_MS);
      expect(outcome()).toBe('running');
      await vi.advanceTimersByTimeAsync(30 * 60_000);
      expect(outcome()).toMatch(/timed out/);
    },
  );

  it('the clone job keeps the shared 120 s', async () => {
    const outcome = await start(CLONE_JOB_KIND);
    await vi.advanceTimersByTimeAsync(SHARED_LIMIT_MS - 1);
    expect(outcome()).toBe('running');
    await vi.advanceTimersByTimeAsync(1);
    expect(outcome()).toBe('Operation timed out after 120000ms');
  });
});
