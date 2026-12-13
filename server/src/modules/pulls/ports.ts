/**
 * pulls — ports of the read-only PR lookup. `PullLookupRepo` is implemented by
 * `PullsRepository`; the container hands it to the service.
 */
export interface PullLookupRepo {
  /** id of PR `number` of repo `repoId` in this workspace; undefined when unknown. Reads only, never syncs. */
  findPullIdByNumber(workspaceId: string, repoId: string, number: number): Promise<string | undefined>;
}

export interface PullLookupDeps {
  pullLookup: PullLookupRepo;
}
