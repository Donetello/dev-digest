import { describe, it, expect } from 'vitest';
import { SmartDiffService } from '../src/modules/reviews/smart-diff-service.js';
import type { ReviewFindingRefs, SmartDiffSourceFile } from '../src/modules/reviews/domain.js';
import type { SmartDiffRepo } from '../src/modules/reviews/ports.js';
import { NotFoundError } from '../src/platform/errors.js';

/** Smart Diff use case, hermetic: an in-memory port built from domain types. */

const WS = 'ws-1';
const PR = 'pr-1';

class MemorySmartDiffRepo implements SmartDiffRepo {
  files: SmartDiffSourceFile[] = [];
  reviews: ReviewFindingRefs[] = [];
  calls: string[] = [];

  async hasPull(workspaceId: string, prId: string) {
    return workspaceId === WS && prId === PR;
  }
  async listFiles() {
    this.calls.push('listFiles');
    return this.files;
  }
  async listReviewFindings() {
    this.calls.push('listReviewFindings');
    return this.reviews;
  }
}

const file = (path: string, additions = 1, deletions = 0): SmartDiffSourceFile => ({ path, additions, deletions });

function setup() {
  const repo = new MemorySmartDiffRepo();
  return { repo, service: new SmartDiffService({ smartDiff: repo }) };
}

describe('SmartDiffService', () => {
  it('puts files of all five roles into five groups in display order, with no findings before a review', async () => {
    const { repo, service } = setup();
    repo.files = [
      file('pnpm-lock.yaml', 10, 2),
      file('README.md', 3),
      file('vitest.config.ts', 1, 1),
      file('src/app.test.ts', 4),
      file('src/app.ts', 5, 5),
    ];

    const view = await service.get(WS, PR);

    expect(view.groups.map((g) => g.role)).toEqual(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
    expect(view.groups.flatMap((g) => g.files).every((f) => f.findingLines.length === 0)).toBe(true);
    expect(view.split).toEqual({ tooBig: false, totalLines: 12 + 3 + 2 + 4 + 10 });
  });

  it('leaves out empty groups and keeps the input order of files inside a group', async () => {
    const { repo, service } = setup();
    repo.files = [file('b.ts'), file('yarn.lock'), file('a.ts')];

    const view = await service.get(WS, PR);

    expect(view.groups.map((g) => g.role)).toEqual(['core', 'boilerplate']);
    expect(view.groups[0]!.files.map((f) => f.path)).toEqual(['b.ts', 'a.ts']);
  });

  it("uses each agent's newest review, drops dismissed findings, de-duplicates lines and ignores unknown paths", async () => {
    const { repo, service } = setup();
    repo.files = [file('src/app.ts')];
    repo.reviews = [
      // newest first
      {
        reviewId: 'r3',
        agentId: 'agent-a',
        findings: [
          { file: 'src/app.ts', startLine: 9, dismissed: false },
          { file: 'src/app.ts', startLine: 12, dismissed: true },
        ],
      },
      {
        reviewId: 'r2',
        agentId: 'agent-b',
        findings: [
          { file: 'src/app.ts', startLine: 9, dismissed: false },
          { file: 'src/gone.ts', startLine: 1, dismissed: false },
        ],
      },
      { reviewId: 'r1', agentId: 'agent-a', findings: [{ file: 'src/app.ts', startLine: 5, dismissed: false }] },
    ];

    const view = await service.get(WS, PR);

    expect(view.groups).toHaveLength(1);
    expect(view.groups[0]!.files[0]!.findingLines).toEqual([9]);
  });

  it('counts every review without an agent on its own, and sorts lines ascending', async () => {
    const { repo, service } = setup();
    repo.files = [file('src/app.ts')];
    repo.reviews = [
      { reviewId: 'r2', agentId: null, findings: [{ file: 'src/app.ts', startLine: 20, dismissed: false }] },
      { reviewId: 'r1', agentId: null, findings: [{ file: 'src/app.ts', startLine: 3, dismissed: false }] },
    ];

    const view = await service.get(WS, PR);

    expect(view.groups[0]!.files[0]!.findingLines).toEqual([3, 20]);
  });

  it('is NotFound for a PR of another workspace and reads nothing', async () => {
    const { repo, service } = setup();

    await expect(service.get('other-ws', PR)).rejects.toBeInstanceOf(NotFoundError);
    expect(repo.calls).toEqual([]);
  });
});
