import type { PrDetail } from '@devdigest/shared';

/**
 * pulls — ports of the read-only PR lookup. `PullLookupRepo` is implemented by
 * `PullsRepository`; the container hands it to the service.
 */
export interface PullLookupRepo {
  /** id of PR `number` of repo `repoId` in this workspace; undefined when unknown. Reads only, never syncs. */
  findPullIdByNumber(workspaceId: string, repoId: string, number: number): Promise<string | undefined>;
}

/** The refresh of a PR from GitHub, written as one unit (the PR brief). Implemented by `PullsRepository`. */
export interface PullRefreshRepo {
  /**
   * Replaces files and commits and sets head_sha and title in one transaction that first locks the PR row.
   * False: the PR is gone and nothing is written.
   */
  refreshFromGitHub(prId: string, detail: PrDetail): Promise<boolean>;
}

export interface PullLookupDeps {
  pullLookup: PullLookupRepo;
}
