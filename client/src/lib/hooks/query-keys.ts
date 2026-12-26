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

  // ---- agents ----
  agents: () => ["agents"] as const,
  agent: (id: Id) => ["agent", id] as const,
  /** Prefix of every agent's detail (invalidates all agents). */
  agentAll: () => ["agent"] as const,
  /** Prefix of every provider's model list (invalidates all providers). */
  providerModelsAll: () => ["provider-models"] as const,
  providerModels: (provider: Id) => ["provider-models", provider] as const,

  // ---- performance: Stats tab and Agent Performance ----
  agentPerformance: (query: string) => ["agent-performance", query] as const,
  agentStats: (id: Id, query: string) => ["agent-stats", id, query] as const,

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
  prBrief: (prId: Id) => ["pr-brief", prId] as const,

  // ---- trace ----
  runTrace: (runId: Id) => ["run-trace", runId] as const,

  // ---- conventions ----
  conventions: (repoId: Id) => ["conventions", repoId] as const,

  // ---- project context ----
  contextDocuments: (repoId: Id) => ["context-documents", repoId] as const,
  /** Prefix of every repository's document list (their `used_by` counts). */
  contextDocumentsAll: () => ["context-documents"] as const,
  contextDocument: (repoId: Id, path: Id) => ["context-document", repoId, path] as const,
  /** Prefix of every document's text and header (its `used_by` count). */
  contextDocumentAll: () => ["context-document"] as const,
  attachedContext: (kind: "agent" | "skill", id: Id, repoId: Id) => ["attached-context", kind, id, repoId] as const,
  /** Prefix of every attached set of every agent and skill. */
  attachedContextAll: () => ["attached-context"] as const,

  // ---- onboarding tour ----
  onboardingTour: (repoId: Id) => ["onboarding-tour", repoId] as const,

  // ---- multi-agent review ----
  runEstimates: () => ["run-estimates"] as const,
  /** The runs of one repository, of all its PRs (`prId` null) or of one. */
  multiAgentRuns: (repoId: Id, prId: Id) => ["multi-agent-runs", repoId, prId ?? null] as const,
  /** Prefix of every run list. */
  multiAgentRunsAll: () => ["multi-agent-runs"] as const,
  multiAgentRun: (id: Id) => ["multi-agent-run", id] as const,
  /** Prefix of every run's results. */
  multiAgentRunAll: () => ["multi-agent-run"] as const,

  // ---- repo-intel ----
  repoIntelState: (repoId: Id) => ["repo-intel-state", repoId] as const,

  // ---- eval pipeline ----
  evalCases: (kind: Id, id: Id) => ["eval-cases", kind, id] as const,
  /** Prefix of every owner's case list. */
  evalCasesAll: () => ["eval-cases"] as const,
  evalCase: (id: Id) => ["eval-case", id] as const,
  evalCaseDraft: (findingId: Id) => ["eval-case-draft", findingId] as const,
  evalRuns: (kind: Id, id: Id, since: Id) => ["eval-runs", kind, id, since ?? null] as const,
  /** Prefix of every owner's run list. */
  evalRunsAll: () => ["eval-runs"] as const,
  evalRun: (id: Id) => ["eval-run", id] as const,
  evalCompare: (a: Id, b: Id) => ["eval-compare", a, b] as const,
  evalDashboard: () => ["eval-dashboard"] as const,

  // ---- export to CI ----
  ciPreview: (agentId: Id, repoId: Id, settings: unknown) => ["ci-preview", agentId, repoId, settings] as const,
  agentCi: (agentId: Id) => ["agent-ci", agentId] as const,
  /** Prefix of every agent's installations and CI history. */
  agentCiAll: () => ["agent-ci"] as const,
  ciRuns: () => ["ci-runs"] as const,
  ciRefresh: () => ["ci-refresh"] as const,
};
