import { describe, it, expect } from 'vitest';
import { PullLookupService } from '../src/modules/pulls/lookup-service.js';
import type { PullLookupRepo } from '../src/modules/pulls/ports.js';
import { NotFoundError } from '../src/platform/errors.js';

const pullLookup: PullLookupRepo = {
  async findPullIdByNumber(workspaceId, repoId, number) {
    return workspaceId === 'ws1' && repoId === 'repo1' && number === 14 ? 'pr-id-14' : undefined;
  },
};

describe('PullLookupService', () => {
  const service = new PullLookupService({ pullLookup });

  it('returns the id and number of a stored PR', async () => {
    await expect(service.get('ws1', 'repo1', 14)).resolves.toEqual({ id: 'pr-id-14', number: 14 });
  });

  it('throws NotFoundError for an unknown number, repo or workspace', async () => {
    await expect(service.get('ws1', 'repo1', 15)).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.get('ws1', 'other', 14)).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.get('ws2', 'repo1', 14)).rejects.toBeInstanceOf(NotFoundError);
  });
});
