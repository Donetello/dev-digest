import type {
  CiFailOn,
  CiPostAs,
  CiRunStatus,
  CiRunTrace,
  CiTarget,
  CiTrigger,
  CiVerdict,
  Provider,
  SkillType,
} from '@devdigest/shared';

/** What GitHub says about a workflow run, as far as the artifact checks need it. */
export interface CiRunFacts {
  id: string;
  attempt: number;
  event: string;
  /** Path of the workflow file, without the `@ref` suffix. */
  path: string;
  headSha: string;
  repositoryId: number;
}

export interface CiSkill {
  id: string;
  name: string;
  type: SkillType;
  version: number;
  description: string;
  body: string;
  enabled: boolean;
}

/** One skill linked to an agent, in the order of the links. */
export interface CiSkillLink {
  enabled: boolean;
  skill: CiSkill;
}

export interface CiAgent {
  id: string;
  name: string;
  provider: Provider;
  model: string;
  systemPrompt: string;
  strategy: 'auto' | 'single-pass' | 'map-reduce';
  ciFailOn: CiFailOn;
  version: number;
}

export interface CiRepoRef {
  id: string;
  owner: string;
  name: string;
  fullName: string;
  defaultBranch: string;
}

export interface CiExportSettings {
  triggers: CiTrigger[];
  post_as: CiPostAs;
}

export interface CiExportFile {
  path: string;
  contents: string;
  editable: boolean;
}

/** An agent installed in a repository (`ci_installations`). */
export interface Installation {
  id: string;
  workspaceId: string;
  agentId: string;
  agentName: string;
  repoId: string | null;
  repo: string;
  slug: string;
  targetType: CiTarget;
  agentVersion: number;
  workflowVersion: number;
  triggers: CiTrigger[];
  postAs: CiPostAs;
  workflowYaml: string;
  workflowEdited: boolean;
  prUrl: string | null;
  installedAt: Date;
}

export type NewInstallation = Omit<Installation, 'id' | 'agentName' | 'installedAt'>;

/** One agent of one CI workflow run (`ci_runs`). */
export interface CiRunRecord {
  id: string;
  repo: string;
  prNumber: number;
  agentId: string | null;
  agentName: string;
  agentVersion: number | null;
  status: CiRunStatus;
  verdict: CiVerdict | null;
  error: string | null;
  critical: number;
  warning: number;
  suggestion: number;
  costUsd: number | null;
  durationMs: number;
  headSha: string;
  githubUrl: string;
  ranAt: Date;
}

/** A verified result of one agent, to be written as `ci_runs`, `agent_runs` and `run_traces`. */
export interface NewCiRun extends Omit<CiRunRecord, 'id'> {
  installationId: string | null;
  agentSlug: string;
  githubRunId: string;
  runAttempt: number;
  model: string | null;
  /** Null without a cost, and when the runner did not say where the cost comes from. */
  costSource: 'billed' | 'estimate' | null;
  tokensIn: number;
  tokensOut: number;
  score: number | null;
  blockers: number;
  grounding: string | null;
  trace: CiRunTrace;
}
