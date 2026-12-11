import { clip } from '../format.js';
import { guarded } from './common.js';
import type { ToolDeps, ToolResult } from './types.js';

export function listAgents(deps: ToolDeps): Promise<ToolResult> {
  return guarded('list_agents', deps, async () => {
    const agents = await deps.api.listAgents();
    if (agents.length === 0) {
      return { text: 'No agents configured; create one in the DevDigest UI (Agents), then call list_agents again.' };
    }
    const enabled = agents.filter((a) => a.enabled).length;
    const lines = agents.map(
      (a) =>
        `- ${clip(a.name, 80)} — id ${a.id} — ${a.enabled ? 'enabled' : 'disabled'} — ${clip(a.provider, 40)}/${clip(a.model, 60)} — ${clip(a.description, 100)}`,
    );
    return {
      text: [`${agents.length} agents (${enabled} enabled):`, ...lines, 'Next: run_agent_on_pr(repo, pr, agent=<id>).'].join('\n'),
    };
  });
}
