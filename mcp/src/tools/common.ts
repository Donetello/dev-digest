import { ApiError, describeApiError } from '../api/errors.js';
import type { RunResult } from '../api/schemas.js';
import { clip } from '../format.js';
import { logError } from '../log.js';
import { RefError } from '../refs.js';
import type { ToolDeps, ToolResult } from './types.js';

export const fail = (text: string): ToolResult => ({ text, isError: true });

/** Runs a handler body; nothing escapes: every failure becomes an isError result with a next step. */
export async function guarded(tool: string, deps: ToolDeps, body: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await body();
  } catch (e) {
    if (e instanceof RefError) return fail(e.message);
    if (e instanceof ApiError) return fail(describeApiError(e, deps.apiUrl));
    const message = e instanceof Error ? e.message : String(e);
    logError(`unexpected error in ${tool}`, { message: clip(message, 200) });
    return fail(`Unexpected error in ${tool}: ${clip(message, 200)}; see the MCP server log (stderr).`);
  }
}

/** The isError answer for a finished run that is not `done`; null for `done` and `running`. */
export function terminalFailure(r: RunResult): ToolResult | null {
  switch (r.status) {
    case 'failed':
      return fail(
        `Review run ${r.run_id} failed: ${clip(r.error, 300) || 'no reason recorded'}. ` +
          "Next: fix the cause (e.g. the agent's model key in DevDigest Settings) and call run_agent_on_pr again; " +
          'the run log is on the PR page in the DevDigest UI.',
      );
    case 'cancelled':
      return fail(`Review run ${r.run_id} was cancelled. Next: call run_agent_on_pr again if you still need the review.`);
    case 'unknown':
      return fail(`Review run ${r.run_id} has no known status; open the PR in the DevDigest UI.`);
    default:
      return null;
  }
}
