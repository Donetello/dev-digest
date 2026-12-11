/**
 * Read-only PR lookup by number: resolves a PR already stored in the DB.
 * Unlike the legacy PullsService it never talks to GitHub and never writes.
 */
import { NotFoundError } from '../../platform/errors.js';
import type { PullLookupDeps } from './ports.js';

export class PullLookupService {
  constructor(private deps: PullLookupDeps) {}

  /** NotFoundError when the PR is not stored for this repo in the workspace. */
  async get(workspaceId: string, repoId: string, number: number): Promise<{ id: string; number: number }> {
    const id = await this.deps.pullLookup.findPullIdByNumber(workspaceId, repoId, number);
    if (!id) throw new NotFoundError('Pull request not found');
    return { id, number };
  }
}
