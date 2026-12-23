import { NotFoundError } from '../../platform/errors.js';
import type { CiDeps } from './ports.js';

const AGENT_RUNS = 10;
const ALL_RUNS = 100;

export class CiReadService {
  constructor(private readonly deps: CiDeps) {}

  async agentCi(workspaceId: string, agentId: string) {
    const agent = await this.deps.ciRepo.getAgent(workspaceId, agentId);
    if (!agent) throw new NotFoundError('Agent not found');
    const installations = await this.deps.ciRepo.listInstallations(workspaceId, { agentId });
    const lastRuns = await this.deps.ciRepo.lastRuns(
      workspaceId,
      installations.map((i) => i.id),
    );
    return {
      installations: installations.map((installation) => ({
        installation,
        lastRun: lastRuns.get(installation.id) ?? null,
      })),
      runs: await this.deps.ciRepo.listRuns(workspaceId, { agentId, limit: AGENT_RUNS }),
    };
  }

  runs(workspaceId: string) {
    return this.deps.ciRepo.listRuns(workspaceId, { limit: ALL_RUNS });
  }
}
