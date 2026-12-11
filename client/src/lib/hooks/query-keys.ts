/* hooks/query-keys.ts — the single home of every TanStack Query key.
   Hooks build their `queryKey` from here and invalidate through the same
   factory, so a key is typed once. Values are plain arrays: changing one
   changes cache identity, so keep them stable. */

type Id = string | null | undefined;

export const queryKeys = {
  // ---- core: settings, secrets, repos, pulls, project context ----
  settings: () => ["settings"] as const,
  secretsStatus: () => ["secrets-status"] as const,
  repos: () => ["repos"] as const,
  pulls: (repoId: Id) => ["pulls", repoId] as const,
  pull: (prId: string | number | null | undefined) => ["pull", prId] as const,
  context: (repoId: Id) => ["context", repoId] as const,

  // ---- agents ----
  agents: () => ["agents"] as const,
  agent: (id: Id) => ["agent", id] as const,
  /** Prefix of every agent's detail (invalidates all agents). */
  agentAll: () => ["agent"] as const,
  /** Prefix of every provider's model list (invalidates all providers). */
  providerModelsAll: () => ["provider-models"] as const,
  providerModels: (provider: Id) => ["provider-models", provider] as const,

  // ---- skills ----
  skills: () => ["skills"] as const,
  skill: (id: Id) => ["skill", id] as const,
  /** Prefix of every skill's detail (its agent count and "Used by" list). */
  skillAll: () => ["skill"] as const,
  skillVersions: (id: Id) => ["skill-versions", id] as const,
  skillVersion: (id: Id, version: number | null | undefined) => ["skill-version", id, version] as const,
  communitySkills: (q: string, lang: string | null, tag: string | null) => ["community-skills", q, lang, tag] as const,
  agentSkills: (agentId: Id) => ["agent-skills", agentId] as const,
  /** Prefix of every agent's skill links (invalidates all agents). */
  agentSkillsAll: () => ["agent-skills"] as const,

  // ---- reviews / runs of one PR ----
  prActiveRuns: (prId: Id) => ["pr-active-runs", prId] as const,
  prRuns: (prId: Id) => ["pr-runs", prId] as const,
  reviews: (prId: Id) => ["reviews", prId] as const,
  prComments: (prId: Id) => ["pr-comments", prId] as const,
  prIntent: (prId: Id) => ["pr-intent", prId] as const,
  prSmartDiff: (prId: Id) => ["pr-smart-diff", prId] as const,
  prBlast: (prId: Id) => ["pr-blast", prId] as const,

  // ---- trace ----
  runTrace: (runId: Id) => ["run-trace", runId] as const,

  // ---- conventions ----
  conventions: (repoId: Id) => ["conventions", repoId] as const,

  // ---- repo-intel ----
  repoIntelState: (repoId: Id) => ["repo-intel-state", repoId] as const,
};
