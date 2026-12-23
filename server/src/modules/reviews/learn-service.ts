import { NotFoundError } from '../../platform/errors.js';
import { learningOf, type LearnedFinding } from './domain.js';
import type { LearnDeps } from './ports.js';

/**
 * Learn from a finding: keep its texts as a learning of the repository. No model is called and no
 * learning is sent to one. One learning per finding; two requests at the same moment are not
 * guarded against (spec, Non-goals).
 */
export class LearnService {
  constructor(private deps: LearnDeps) {}

  async learn(workspaceId: string, findingId: string): Promise<LearnedFinding> {
    const finding = await this.deps.learnings.findFinding(workspaceId, findingId);
    if (!finding) throw new NotFoundError('Finding not found');
    const memoryId =
      (await this.deps.learnings.learningIdOf(workspaceId, findingId)) ??
      (await this.deps.learnings.insert(workspaceId, finding.repoId, learningOf(finding)));
    return { finding, memoryId };
  }
}
