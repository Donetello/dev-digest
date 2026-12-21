import { NotFoundError, ValidationError } from '../../platform/errors.js';
import type { PromoteDeps } from './ports.js';

/**
 * Make an older config version the current one. It is a new version (never a rewind), so the
 * history stays append-only and an eval run on the promoted config gets its own version number.
 */
export async function promoteAgentVersion(
  deps: PromoteDeps,
  workspaceId: string,
  agentId: string,
  version: number,
): Promise<void> {
  const result = await deps.agentsRepo.promoteVersion(workspaceId, agentId, version);
  if (result === 'version_invalid') {
    throw new ValidationError('Stored config of this agent version is invalid and cannot be promoted');
  }
  if (result !== 'promoted') throw new NotFoundError('Agent version not found');
}
