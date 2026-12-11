import { clip, fitLines } from '../format.js';
import { requireRepo } from '../refs.js';
import { guarded } from './common.js';
import type { ToolDeps, ToolResult } from './types.js';

export interface GetConventionsInput {
  repo: string;
  status?: 'accepted' | 'all' | undefined;
}

const CAP = 4_000;

export function getConventions(deps: ToolDeps, input: GetConventionsInput): Promise<ToolResult> {
  return guarded('get_conventions', deps, async () => {
    requireRepo(input.repo);
    const { repoId, label } = await deps.refs.resolveRepo(input.repo);
    const list = await deps.api.listConventions(repoId);
    const accepted = list.candidates.filter((c) => c.accepted);
    const pending = list.candidates.filter((c) => !c.accepted && !c.rejected);
    const all = input.status === 'all';

    if (accepted.length === 0 && pending.length === 0) {
      return {
        text: `No conventions extracted yet for ${label}; run the conventions scan on the repository's Conventions page in the DevDigest UI.`,
      };
    }
    if (accepted.length === 0 && !all) {
      return {
        text: `No accepted conventions yet; ${pending.length} pending — call get_conventions with status "all", or accept them in the DevDigest UI.`,
      };
    }
    const shown = all ? [...accepted, ...pending] : accepted;
    const lines = shown.map((c) => {
      const where =
        c.evidence_start_line === null
          ? c.evidence_path
          : `${c.evidence_path}:${c.evidence_start_line}${c.evidence_end_line === null ? '' : `-${c.evidence_end_line}`}`;
      const rule = clip(c.rule, 200).replace(/\s+/g, ' ');
      return `- ${c.accepted ? '' : '(pending) '}[${clip(c.category, 40) || 'general'}] ${rule} — ${where}`;
    });
    const scan = list.last_scan_at ? list.last_scan_at.slice(0, 10) : 'never';
    const header = `Conventions for ${label}: ${accepted.length} accepted, ${pending.length} pending (last scan ${scan}). Showing: ${all ? 'accepted + pending' : 'accepted'}.`;
    return { text: fitLines(header, lines, CAP, 'Output truncated: showing <k> of <n> conventions.') };
  });
}
