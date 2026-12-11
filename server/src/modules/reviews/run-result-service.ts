import { NotFoundError } from '../../platform/errors.js';
import { buildRunResult, type RunResult } from './domain.js';
import type { RunResultDeps } from './ports.js';

/**
 * Run-result use case: the status of one agent run plus its review and
 * findings, for clients that poll a run (the MCP server). Read-only.
 */
export class RunResultService {
  constructor(private readonly deps: RunResultDeps) {}

  /** NotFoundError when the run is not in the workspace. */
  async get(workspaceId: string, runId: string): Promise<RunResult> {
    const { runResults } = this.deps;
    const run = await runResults.getRun(workspaceId, runId);
    if (!run) throw new NotFoundError('Run not found');
    return buildRunResult(run, await runResults.listReviews(workspaceId, runId));
  }
}
