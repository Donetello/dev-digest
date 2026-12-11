import { describe, it, expect } from 'vitest';
import { RunResultService } from '../src/modules/reviews/run-result-service.js';
import { toRunStatus, type RunRecord, type RunReviewRecord } from '../src/modules/reviews/domain.js';
import type { RunResultRepo } from '../src/modules/reviews/ports.js';
import { NotFoundError } from '../src/platform/errors.js';

/** Run-result use case, hermetic: an in-memory port built from domain types. */

const WS = 'ws-1';
const RUN = 'run-1';

class MemoryRunResultRepo implements RunResultRepo {
  run: RunRecord | undefined;
  reviews: RunReviewRecord[] = [];
  calls: { method: string; workspaceId: string }[] = [];

  async getRun(workspaceId: string, runId: string) {
    this.calls.push({ method: 'getRun', workspaceId });
    return workspaceId === WS && runId === RUN ? this.run : undefined;
  }
  async listReviews(workspaceId: string) {
    this.calls.push({ method: 'listReviews', workspaceId });
    return this.reviews;
  }
}

const run = (over: Partial<RunRecord> = {}): RunRecord => ({
  id: RUN,
  prId: 'pr-1',
  prNumber: 14,
  repoFullName: 'acme/api',
  agentId: 'ag-1',
  agentName: 'Security',
  status: 'done',
  error: null,
  ranAt: new Date('2026-01-01T10:00:00Z'),
  durationMs: 1000,
  ...over,
});

const review = (id: string, createdAt: string, dismissed = false): RunReviewRecord => ({
  id,
  verdict: 'approve',
  summary: null,
  score: 80,
  createdAt: new Date(createdAt),
  findings: [
    {
      id: `${id}-f`,
      severity: 'major',
      category: 'bug',
      title: 't',
      file: 'a.ts',
      startLine: 1,
      endLine: 2,
      rationale: 'r',
      suggestion: null,
      confidence: 0.5,
      dismissed,
    },
  ],
});

function setup() {
  const repo = new MemoryRunResultRepo();
  return { repo, service: new RunResultService({ runResults: repo }) };
}

describe('RunResultService', () => {
  it('throws NotFoundError for an unknown run and does not list reviews', async () => {
    const { repo, service } = setup();
    await expect(service.get(WS, RUN)).rejects.toBeInstanceOf(NotFoundError);
    expect(repo.calls.map((c) => c.method)).toEqual(['getRun']);
  });

  it('treats a run of another workspace as not found', async () => {
    const { repo, service } = setup();
    repo.run = run();
    await expect(service.get('ws-2', RUN)).rejects.toBeInstanceOf(NotFoundError);
  });

  it.each([
    ['running', 'running'],
    ['done', 'done'],
    ['failed', 'failed'],
    ['cancelled', 'cancelled'],
    [null, 'unknown'],
    ['weird', 'unknown'],
  ] as const)('maps status %s to %s', (raw, expected) => {
    expect(toRunStatus(raw)).toBe(expected);
  });

  it('returns review null when the run has no review', async () => {
    const { repo, service } = setup();
    repo.run = run({ status: 'running' });
    const result = await service.get(WS, RUN);
    expect(result.run.status).toBe('running');
    expect(result.review).toBeNull();
  });

  it('picks the newest of two reviews and keeps the dismissed flag', async () => {
    const { repo, service } = setup();
    repo.run = run();
    repo.reviews = [review('old', '2026-01-01T10:00:00Z'), review('new', '2026-01-02T10:00:00Z', true)];
    const result = await service.get(WS, RUN);
    expect(result.review?.id).toBe('new');
    expect(result.review?.findings[0]?.dismissed).toBe(true);
  });

  it('passes the workspace id to both port calls', async () => {
    const { repo, service } = setup();
    repo.run = run();
    await service.get(WS, RUN);
    expect(repo.calls).toEqual([
      { method: 'getRun', workspaceId: WS },
      { method: 'listReviews', workspaceId: WS },
    ]);
  });
});
