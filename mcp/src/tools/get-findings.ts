import { z } from 'zod';
import { ApiError } from '../api/errors.js';
import { clip } from '../format.js';
import { toFindingsView, type Severity } from '../run-view.js';
import { fail, guarded, terminalFailure } from './common.js';
import type { ToolDeps, ToolResult } from './types.js';

export interface GetFindingsInput {
  run_id: string;
  min_severity?: Severity | undefined;
  limit?: number | undefined;
  response_format?: 'concise' | 'detailed' | undefined;
}

const DEFAULT_LIMIT = 10;
const RETRY_AFTER_SECONDS = 30;

export function getFindings(deps: ToolDeps, input: GetFindingsInput): Promise<ToolResult> {
  return guarded('get_findings', deps, async () => {
    if (!z.string().uuid().safeParse(input.run_id).success) {
      return fail(`run_id must be the id returned by run_agent_on_pr (a UUID); got "${clip(input.run_id, 80)}".`);
    }
    let result;
    try {
      result = await deps.api.getRunResult(input.run_id);
    } catch (e) {
      if (e instanceof ApiError && e.kind === 'not_found') {
        return fail(`run '${input.run_id}' not found; run ids come from run_agent_on_pr (call it to start a review).`);
      }
      throw e;
    }
    const failure = terminalFailure(result);
    if (failure) return failure;
    const view = toFindingsView(result, {
      limit: input.limit ?? DEFAULT_LIMIT,
      format: input.response_format ?? 'concise',
      ...(input.min_severity ? { minSeverity: input.min_severity } : {}),
    });
    if (result.status === 'running') {
      const value = {
        ...view.value,
        retry_after_seconds: RETRY_AFTER_SECONDS,
        note: `Review still running; call get_findings again in ~${RETRY_AFTER_SECONDS} s.`,
      };
      return { text: JSON.stringify(value), structured: value };
    }
    return { text: view.text, structured: view.value };
  });
}
