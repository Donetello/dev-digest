import type { GitHubClient, LLMProvider, PrDetail, RunTrace, UnifiedDiff } from '@devdigest/shared';
import type { PromptIntent } from '@devdigest/reviewer-core';
import type { ClosingIssueReader, FeatureModelSettings, GitRefReader } from '../../platform/ports.js';
import type { PinoLike } from '../../platform/run-logger.js';
import type { RunBus } from '../../platform/sse.js';
import type {
  LearnableFinding,
  Learning,
  NewStoredIntent,
  PullForIntent,
  ReviewFindingRefs,
  RunRecord,
  RunReviewRecord,
  SmartDiffSourceFile,
  StoredIntent,
} from './domain.js';
import type { BriefBlastIn, BriefReviewIn } from './domain/brief-facts.js';
import type { StoredBrief } from './domain/brief-record.js';

/** How far an open run of a multi-agent run is. */
export type RunPhase = 'preparing' | 'reviewing';

/** A review of one PR by several agents, ready to run. */
export interface OpenedReview {
  headSha: string;
  hasDiff: boolean;
  /** In the order the agents were asked for. */
  agents: { id: string; name: string; provider: string; model: string }[];
  /** One diff and one intent for all; returns the runner of one agent. Rejects with a readable reason. */
  prepare(runIds: string[], log?: PinoLike): Promise<(index: number) => Promise<void>>;
  /** The trace of a run that is closed from outside its runner. */
  closedTrace(index: number, runId: string, durationMs: number): RunTrace;
}

/** What opening a multi-agent review reads of a pull request; the runner gets it back as it came. */
export interface ReviewPullRef {
  repoId: string;
  headSha: string;
}

/** What opening a multi-agent review reads of an agent; the runner gets it back as it came. */
export interface ReviewAgentRef {
  id: string;
  name: string;
  provider: string;
  model: string;
}

/** The steps of one multi-agent run, logged into all its runs. */
export interface ReviewBatch<Agent> {
  info(msg: string): void;
  /** Rejects with a readable reason. */
  loadDiff(): Promise<UnifiedDiff>;
  /** Undefined: the agents run without an intent. */
  loadIntent(diff: UnifiedDiff): Promise<PromptIntent | undefined>;
  /** Never rejects. A run that has left `running` is not written again. */
  runAgent(agent: Agent, runId: string, diff: UnifiedDiff, intent: PromptIntent | undefined): Promise<void>;
}

/** Everything opening a multi-agent review (`multi-source.ts`) needs. */
export interface MultiSourceDeps<Pull extends ReviewPullRef, Repo, Agent extends ReviewAgentRef> {
  reviews: {
    getPull(workspaceId: string, prId: string): Promise<Pull | undefined>;
    getRepo(repoId: string): Promise<Repo | undefined>;
    getPrFiles(prId: string): Promise<{ patch: string | null }[]>;
  };
  agents: { getById(workspaceId: string, id: string): Promise<Agent | undefined> };
  runner: {
    /** `onFallback` gets a line for the run log when the stored patches are used. */
    loadDiff(workspaceId: string, pull: Pull, repo: Repo, onFallback: (line: string) => void): Promise<UnifiedDiff>;
    openBatch(workspaceId: string, pull: Pull, repo: Repo, runIds: string[], log?: PinoLike): ReviewBatch<Agent>;
    closedTrace(pull: Pull, agent: Agent, runId: string, durationMs: number): RunTrace;
  };
}

/** Everything the parallel run (`multi-run.ts`) needs. */
export interface MultiRunDeps {
  source: {
    /** Undefined: the PR or one of the agents is not in the workspace. */
    openMulti(workspaceId: string, prId: string, agentIds: string[]): Promise<OpenedReview | undefined>;
  };
  runs: {
    /** Writes the end of a run that is still `running`, with its trace; false: it was not. */
    closeAgentRun(
      runId: string,
      values: { status: 'failed' | 'cancelled'; error: string; durationMs: number | null },
      trace: RunTrace,
    ): Promise<boolean>;
  };
  runBus: Pick<RunBus, 'publish' | 'cancel' | 'complete' | 'settle'>;
  deadlineMs: number;
}

/** An opened parallel run that has not started yet. */
export interface MultiRunTarget {
  headSha: string;
  hasDiff: boolean;
  agents: OpenedReview['agents'];
  /** Runs in the background; `runIds` are in the order of `agents`. */
  start(run: { startedAt: Date; runIds: string[] }, onFinished: () => void, log?: PinoLike): void;
}

/** Persistence the intent use case needs. Speaks domain types only. */
export interface IntentRepo {
  /** The pull request with its repository, or undefined when it is not in the workspace. */
  getPull(workspaceId: string, prId: string): Promise<PullForIntent | undefined>;
  /** Up to `limit` commit messages of the PR, in commit order. */
  listCommitMessages(prId: string, limit: number): Promise<string[]>;
  /** The PR's changed files with their patches (a patch may be null). */
  listFiles(prId: string): Promise<{ path: string; additions: number; deletions: number; patch: string | null }[]>;
  get(prId: string): Promise<StoredIntent | undefined>;
  upsert(prId: string, value: NewStoredIntent): Promise<StoredIntent>;
}

/** Persistence the Smart Diff use case needs. Speaks domain types only. */
export interface SmartDiffRepo {
  /** True when the PR exists in this workspace. */
  hasPull(workspaceId: string, prId: string): Promise<boolean>;
  /** The PR's changed files, ordered by path. */
  listFiles(prId: string): Promise<SmartDiffSourceFile[]>;
  /** Every review of the PR, newest first, with its findings' anchors. */
  listReviewFindings(prId: string): Promise<ReviewFindingRefs[]>;
}

/** Everything the Smart Diff use case needs. The container satisfies it structurally. */
export interface SmartDiffDeps {
  smartDiff: SmartDiffRepo;
}

/** Persistence the run-result use case needs. Speaks domain types only. */
export interface RunResultRepo {
  /** The run with its agent name, PR number and repo full name; undefined when not in this workspace. */
  getRun(workspaceId: string, runId: string): Promise<RunRecord | undefined>;
  /** Reviews with reviews.run_id = runId in this workspace, each with its findings ordered by file, start line. */
  listReviews(workspaceId: string, runId: string): Promise<RunReviewRecord[]>;
}

/** Everything the run-result use case needs. The container satisfies it structurally. */
export interface RunResultDeps {
  runResults: RunResultRepo;
}

/** Persistence the Learn use case needs. Speaks domain types only. */
export interface LearningRepo {
  /** The finding with its PR and agent; undefined when it is gone or in another workspace. */
  findFinding(workspaceId: string, findingId: string): Promise<LearnableFinding | undefined>;
  /** The id of the learning made from this finding, if one exists. */
  learningIdOf(workspaceId: string, findingId: string): Promise<string | undefined>;
  /** Stores a learning of one repository and returns its id. */
  insert(workspaceId: string, repoId: string, learning: Learning): Promise<string>;
}

/** Everything the Learn use case needs: no model and no embedder. The container satisfies it structurally. */
export interface LearnDeps {
  learnings: LearningRepo;
}

/** Where the use case reports progress; the run logger satisfies it as is. */
export interface IntentEvents {
  info(msg: string, data?: unknown): void;
  tool(msg: string, data?: unknown): void;
  result(msg: string, data?: unknown): void;
}

/** Minimal pino-compatible logger. */
export interface Log {
  info(obj: unknown, msg?: string): void;
  warn(obj: unknown, msg?: string): void;
}

/**
 * Everything the intent use case needs. The container satisfies it
 * structurally; there is deliberately no URL fetcher in here: links to other
 * places are recorded, never loaded.
 */
export interface IntentDeps {
  intents: IntentRepo;
  featureModels: FeatureModelSettings;
  gitRefReader: GitRefReader;
  closingIssues(): Promise<ClosingIssueReader>;
  github(): Promise<Pick<GitHubClient, 'getIssue'>>;
  llm(id: 'openai' | 'anthropic' | 'openrouter'): Promise<LLMProvider>;
}

/** The pull request as the PR brief needs it. */
export interface BriefPull {
  id: string;
  number: number;
  title: string;
  headSha: string;
  lastReviewedSha: string | null;
  repo: { owner: string; name: string };
}

/** Persistence the PR brief use case needs. Speaks domain types only. */
export interface BriefRepo {
  /** The pull request with its repository, or undefined when it is not in the workspace. */
  getPull(workspaceId: string, prId: string): Promise<BriefPull | undefined>;
  /** The PR's stored changed files. */
  listFiles(prId: string): Promise<{ path: string; additions: number; deletions: number }[]>;
  /** Every review of the PR, newest first; `startedAt` is the start of its run, else the time of the review. */
  listReviews(prId: string): Promise<BriefReviewIn[]>;
  /** When the stored Intent was derived and when the newest review of the PR was made. */
  freshness(prId: string): Promise<{ intentUpdatedAt: Date | null; lastReviewAt: Date | null }>;
  /** The stored brief; null when there is none or it has another shape. */
  read(prId: string): Promise<StoredBrief | null>;
  /** Replaces the brief in one transaction that first locks the PR row; false: the PR is gone, nothing written. */
  save(prId: string, record: StoredBrief): Promise<boolean>;
}

/**
 * Everything the PR brief use case needs. The container satisfies it structurally; `pullRefresh` and
 * `blastView` are facades the container builds over the `pulls` and `blast` modules.
 */
export interface BriefDeps {
  briefs: BriefRepo;
  intents: Pick<IntentRepo, 'get'>;
  featureModels: FeatureModelSettings;
  github(): Promise<Pick<GitHubClient, 'getPullRequest'>>;
  /** Replaces files and commits and sets head_sha and title of the PR in one transaction; false: the PR is gone. */
  pullRefresh: { refreshFromGitHub(prId: string, detail: PrDetail): Promise<boolean> };
  blastView: { get(workspaceId: string, prId: string): Promise<BriefBlastIn> };
  llmOnce(id: 'openai' | 'anthropic' | 'openrouter'): Promise<{ provider: LLMProvider; requests(): number }>;
}
