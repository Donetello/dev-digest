import { ApiError, describeApiError } from '../api/errors.js';
import { clip } from '../format.js';
import { logError, logInfo } from '../log.js';
import { requireRepo } from '../refs.js';
import { toFindingsView } from '../run-view.js';
import { waitForRun } from '../run-wait.js';
import { fail, guarded, terminalFailure } from './common.js';
import type { ToolContext, ToolDeps, ToolResult } from './types.js';

export interface RunAgentOnPrInput {
  repo: string;
  pr: number;
  agent: string;
}

function minutes(ms: number): string {
  return (ms / 60_000).toFixed(1).replace(/\.0$/, '');
}

/**
 * Starts ONE review, waits until it finishes and returns the compact findings. Everything that can reject the call
 * happens before the first request that writes to the database.
 */
export function runAgentOnPr(deps: ToolDeps, input: RunAgentOnPrInput, ctx: ToolContext): Promise<ToolResult> {
  return guarded('run_agent_on_pr', deps, async () => {
    requireRepo(input.repo); // local, no network

    const agents = await deps.api.listAgents();
    if (!agents.some((a) => a.id === input.agent)) {
      const byName = agents.find((a) => a.name.toLowerCase() === input.agent.toLowerCase());
      if (byName) {
        return fail(`agent '${clip(input.agent, 80)}' is a name, not an id; call run_agent_on_pr again with agent='${byName.id}'.`);
      }
      return fail(`agent '${clip(input.agent, 80)}' not found; call list_agents for valid ids.`);
    }
    const agent = agents.find((a) => a.id === input.agent)!;

    const repo = await deps.refs.resolveRepo(input.repo);
    const pull = await deps.refs.resolvePull(repo.repoId, repo.label, input.pr);
    await deps.api.preparePull(pull.prId);

    let runId: string;
    try {
      const started = await deps.api.startReview(pull.prId, agent.id);
      const first = started.runs[0];
      if (!first) return fail('The review did not start: the API returned no run. Check the agent in the DevDigest UI and retry.');
      runId = first.run_id;
    } catch (e) {
      if (e instanceof ApiError && e.kind === 'not_found') {
        return fail(`${e.message}. Call list_agents and check repo/pr, then retry.`);
      }
      throw e;
    }
    logInfo('run started', { runId });
    let step = 0;
    const progress = (message: string) => ctx.reportProgress(step++, message);
    await progress(`Review started: ${clip(agent.name, 80)} on ${pull.label} (run ${runId})`);

    const outcome = await waitForRun(deps.api, runId, {
      timeoutMs: deps.runTimeoutMs,
      signal: ctx.signal,
      ...(deps.poll ? { poll: deps.poll } : {}),
      onProgress: (ms, last) => progress(`Review running: ${last?.status ?? 'running'}, ${Math.round(ms / 1000)} s elapsed`),
    });

    switch (outcome.kind) {
      case 'finished': {
        const failure = terminalFailure(outcome.result);
        if (failure) return failure;
        const view = toFindingsView(outcome.result, { limit: 10, format: 'concise' });
        return { text: view.text, structured: view.value };
      }
      case 'timeout':
        return fail(
          `The review is still running after ${minutes(deps.runTimeoutMs)} min (limit DEVDIGEST_MCP_RUN_TIMEOUT_MS). ` +
            `It continues in DevDigest: call get_findings with run_id=${runId} later.`,
        );
      case 'aborted':
        try {
          await deps.api.cancelRun(runId);
        } catch (e) {
          logError('cancel failed', { runId, message: e instanceof Error ? clip(e.message, 100) : 'unknown' });
        }
        return fail(`Cancelled by the client; review run ${runId} was cancelled in DevDigest.`);
      case 'api_error':
        return fail(`${describeApiError(outcome.error, deps.apiUrl)} The review may still be running: call get_findings with run_id=${runId}.`);
    }
  });
}
