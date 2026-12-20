/** What the "promote a version" use case needs from the outside. */
export type PromoteResult = 'agent_missing' | 'version_missing' | 'version_invalid' | 'promoted';

export type PromoteDeps = {
  agentsRepo: {
    /**
     * Copy the config of `version` into the agent as a NEW version (current + 1) and record it
     * in `agent_versions`. Workspace-scoped; nothing is written unless it returns `promoted`.
     */
    promoteVersion(workspaceId: string, agentId: string, version: number): Promise<PromoteResult>;
  };
};
