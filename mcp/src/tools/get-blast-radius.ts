import { clip, fitLines, TEXT_CAP } from '../format.js';
import { requireRepo } from '../refs.js';
import { guarded } from './common.js';
import type { ToolDeps, ToolResult } from './types.js';

export interface GetBlastRadiusInput {
  repo: string;
  pr: number;
}

const VALUE_MAX = 200;
const NO_FILES =
  "DevDigest has not stored this PR's changed files yet: open the PR once in the DevDigest UI (or call run_agent_on_pr for it), " +
  'then call get_blast_radius again.';

/** Read-only: GET /repos, GET /repos/:id/pulls/:number, GET /pulls/:id/blast. Never the syncing PR endpoints. */
export function getBlastRadius(deps: ToolDeps, input: GetBlastRadiusInput): Promise<ToolResult> {
  return guarded('get_blast_radius', deps, async () => {
    requireRepo(input.repo);
    const { repoId, label: repoLabel } = await deps.refs.resolveRepo(input.repo);
    const { prId, label } = await deps.refs.lookupPull(repoId, repoLabel, input.pr);
    const blast = await deps.api.getBlast(prId);

    if (blast.reason === 'no_pr_files') return { text: NO_FILES };

    const header = [`Blast radius of ${label}: ${clip(blast.summary, 300)}`];
    if (blast.degraded) {
      header.push(
        `Index incomplete (${clip(blast.reason, 60) || 'unknown'}): results may miss callers; resync the repository in the DevDigest UI.`,
      );
    }

    const lines: string[] = [];
    for (const group of blast.downstream) {
      const n = group.callers.length;
      lines.push(`${clip(group.symbol, VALUE_MAX)} - ${n} ${n === 1 ? 'caller' : 'callers'}`);
      for (const c of group.callers) {
        lines.push(`  <- ${clip(c.file, VALUE_MAX)}:${c.line} (${clip(c.name, VALUE_MAX)})`);
      }
      if (group.endpoints_affected.length > 0) {
        lines.push(`  endpoints: ${group.endpoints_affected.map((e) => clip(e, VALUE_MAX)).join(', ')}`);
      }
      if (group.crons_affected.length > 0) {
        lines.push(`  crons: ${group.crons_affected.map((c) => clip(c, VALUE_MAX)).join(', ')}`);
      }
    }
    return { text: fitLines(header.join('\n'), lines, TEXT_CAP.concise, 'Output truncated: showing <k> of <n> lines.') };
  });
}
