import { describe, it, expect, vi } from 'vitest';
import type { UnifiedDiff } from '@devdigest/shared';
import { MultiReviewSource } from '../src/modules/reviews/multi-source.js';
import type { ReviewBatch } from '../src/modules/reviews/ports.js';

/** Opening a review of one PR by several agents, with in-memory reads and a fake runner. */
const PULL = { id: 'pr', repoId: 'repo', headSha: 'abc' };
const REPO = { id: 'repo' };
const agent = (id: string) => ({ id, name: `Agent ${id}`, provider: 'openai', model: 'm' });
type Agent = ReturnType<typeof agent>;

const diffOf = (...paths: string[]): UnifiedDiff => ({
  raw: '',
  files: paths.map((path) => ({ path, additions: 1, deletions: 0, hunks: [] })),
});

function harness(opts: { patch?: string | null; early?: UnifiedDiff; fallback?: string; late?: UnifiedDiff } = {}) {
  const batch = {
    info: vi.fn<ReviewBatch<Agent>['info']>(),
    loadDiff: vi.fn<ReviewBatch<Agent>['loadDiff']>(async () => opts.late ?? diffOf('late.ts')),
    loadIntent: vi.fn<ReviewBatch<Agent>['loadIntent']>(async () => undefined),
    runAgent: vi.fn<ReviewBatch<Agent>['runAgent']>(async () => {}),
  };
  const loadDiff = vi.fn(
    async (_ws: string, _pull: typeof PULL, _repo: typeof REPO, onFallback: (line: string) => void) => {
      if (opts.fallback) onFallback(opts.fallback);
      return opts.early ?? diffOf('early.ts');
    },
  );
  const source = new MultiReviewSource<typeof PULL, typeof REPO, Agent>({
    reviews: {
      getPull: async (ws, id) => (ws === 'ws' && id === PULL.id ? PULL : undefined),
      getRepo: async () => REPO,
      getPrFiles: async () => [{ patch: opts.patch === undefined ? '@@ -1 +1 @@' : opts.patch }],
    },
    agents: { getById: async (_ws, id) => (id === 'gone' ? undefined : agent(id)) },
    runner: {
      loadDiff,
      openBatch: () => batch,
      closedTrace: () => {
        throw new Error('not used here');
      },
    },
  });
  return { source, batch, loadDiff };
}

describe('opening a multi-agent review', () => {
  it('opens nothing for a PR or an agent that is not in the workspace', async () => {
    const { source } = harness();
    // A PR of another workspace is not found.
    expect(await source.openMulti('other', 'pr', ['a'])).toBeUndefined();
    // One missing agent rejects the whole start, not only that agent.
    expect(await source.openMulti('ws', 'pr', ['a', 'gone'])).toBeUndefined();
  });

  it('with stored patches loads the diff once, in the run, and gives each run its own agent', async () => {
    const { source, batch, loadDiff } = harness();
    const review = (await source.openMulti('ws', 'pr', ['b', 'a']))!;
    // The stored commit and the agents, in the order they were asked for, go to the caller.
    expect(review).toMatchObject({ headSha: 'abc', hasDiff: true, agents: [agent('b'), agent('a')] });

    const run = await review.prepare(['r1', 'r2']);
    await run(1);
    // The diff is not loaded before the run when patches are stored.
    expect(loadDiff).not.toHaveBeenCalled();
    // The second run belongs to the second agent and gets the shared diff.
    expect(batch.runAgent.mock.calls).toEqual([[agent('a'), 'r2', diffOf('late.ts'), undefined]]);
  });

  it('without stored patches reviews the diff it has already loaded and logs where it came from', async () => {
    const { source, batch } = harness({ patch: null, fallback: 'stored patches used' });
    const review = (await source.openMulti('ws', 'pr', ['a']))!;
    // A diff found in the clone is enough to start.
    expect(review.hasDiff).toBe(true);

    await (await review.prepare(['r1']))(0);
    // The run does not load the diff a second time.
    expect(batch.loadDiff).not.toHaveBeenCalled();
    // The fallback found before the run existed is still written to its log.
    expect(batch.info.mock.calls).toEqual([['stored patches used']]);
    // The agent reviews the diff that was loaded on opening.
    expect(batch.runAgent.mock.calls[0]![2]).toEqual(diffOf('early.ts'));
  });

  it('says that there is no diff when neither patches nor the clone give one', async () => {
    const { source } = harness({ patch: null, early: diffOf() });
    // The caller can refuse the start before any run is stored.
    expect((await source.openMulti('ws', 'pr', ['a']))!.hasDiff).toBe(false);
  });

  it('fails the preparation when the diff turns out to be empty', async () => {
    const { source, batch } = harness({ late: diffOf() });
    const review = (await source.openMulti('ws', 'pr', ['a']))!;
    // An empty diff is a readable failure, not an approval of nothing.
    await expect(review.prepare(['r1'])).rejects.toThrow('The PR diff is empty');
    // No model is asked for an intent of an empty diff.
    expect(batch.loadIntent).not.toHaveBeenCalled();
  });
});
