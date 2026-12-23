/**
 * Opens a review of one PR by several agents that the caller runs in parallel (`multi-run.ts`).
 * It decides what is reviewed and whether there is anything to review; the pull request, the
 * repository and the agents are handed on to the runner as they came.
 */
import type { UnifiedDiff } from '@devdigest/shared';
import type { MultiSourceDeps, OpenedReview, ReviewAgentRef, ReviewPullRef } from './ports.js';

export class MultiReviewSource<Pull extends ReviewPullRef, Repo, Agent extends ReviewAgentRef> {
  constructor(private deps: MultiSourceDeps<Pull, Repo, Agent>) {}

  /**
   * Undefined: the PR or one of the agents is not in the workspace. With stored file patches the
   * diff is loaded in `prepare`; without any it is loaded here and that same diff is used, so a
   * run loads its diff once.
   */
  async openMulti(workspaceId: string, prId: string, agentIds: string[]): Promise<OpenedReview | undefined> {
    const { reviews, agents: agentsRepo, runner } = this.deps;
    const pull = await reviews.getPull(workspaceId, prId);
    if (!pull) return undefined;
    const repo = await reviews.getRepo(pull.repoId);
    if (!repo) return undefined;
    const found = await Promise.all(agentIds.map((id) => agentsRepo.getById(workspaceId, id)));
    const agents = found.filter((agent) => agent !== undefined);
    if (agents.length !== agentIds.length) return undefined;

    let preloaded: UnifiedDiff | undefined;
    let fallback: string | undefined;
    const files = await reviews.getPrFiles(prId);
    if (!files.some((f) => f.patch)) {
      preloaded = await runner.loadDiff(workspaceId, pull, repo, (line) => {
        fallback = line;
      });
    }

    return {
      headSha: pull.headSha,
      hasDiff: !preloaded || preloaded.files.length > 0,
      agents: agents.map(({ id, name, provider, model }) => ({ id, name, provider, model })),
      prepare: async (runIds, log) => {
        const batch = runner.openBatch(workspaceId, pull, repo, runIds, log);
        if (fallback) batch.info(fallback);
        const diff = preloaded ?? (await batch.loadDiff());
        if (diff.files.length === 0) throw new Error('The PR diff is empty — there is nothing to review');
        const intent = await batch.loadIntent(diff);
        return (index) => batch.runAgent(agents[index]!, runIds[index]!, diff, intent);
      },
      closedTrace: (index, runId, durationMs) => runner.closedTrace(pull, agents[index]!, runId, durationMs),
    };
  }
}
