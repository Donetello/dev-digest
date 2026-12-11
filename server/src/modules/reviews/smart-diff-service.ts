import { NotFoundError } from '../../platform/errors.js';
import { buildSmartDiff, latestFindingRefs, type SmartDiffView } from './domain.js';
import type { SmartDiffDeps } from './ports.js';

/**
 * Smart Diff use case: the PR's files grouped by role, with the lines of the
 * current findings. Deterministic and read-only: it never calls a model.
 */
export class SmartDiffService {
  constructor(private readonly deps: SmartDiffDeps) {}

  /** NotFoundError when the PR is not in the workspace. */
  async get(workspaceId: string, prId: string): Promise<SmartDiffView> {
    const { smartDiff } = this.deps;
    if (!(await smartDiff.hasPull(workspaceId, prId))) throw new NotFoundError('Pull request not found');
    const [files, reviews] = await Promise.all([smartDiff.listFiles(prId), smartDiff.listReviewFindings(prId)]);
    return buildSmartDiff(files, latestFindingRefs(reviews));
  }
}
