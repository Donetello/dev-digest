/**
 * Composition root. The ONLY file that knows both the adapters and the feature
 * modules: it sits next to `app.ts`, outside `platform/`, so `platform/`,
 * `adapters/` and `db/` never import a module.
 */
import type {
  AuthProvider,
  SecretsProvider,
  GitHubClient,
  GitClient,
  CodeIndex,
  Embedder,
  LLMProvider,
} from '@devdigest/shared';
import type { AppConfig } from './platform/config.js';
import type { Db } from './db/client.js';
import { JobRunner } from './platform/jobs.js';
import { runBus, type RunBus } from './platform/sse.js';
import { LocalSecretsProvider } from './adapters/secrets/local.js';
import { LocalNoAuthProvider } from './adapters/auth/local.js';
import { OctokitGitHubClient } from './adapters/github/octokit.js';
import { SimpleGitClient } from './adapters/git/simple-git.js';
import { RipgrepCodeIndex } from './adapters/codeindex/ripgrep.js';
import { OpenAIProvider } from './adapters/llm/openai.js';
import { AnthropicProvider } from './adapters/llm/anthropic.js';
import { OpenAIEmbedder } from './adapters/embedder/openai.js';
import { OpenRouterProvider } from '@devdigest/reviewer-core';
import { estimateCost } from './adapters/llm/pricing.js';
import { singleDispatch } from './adapters/llm/single-dispatch.js';
import { PriceBook } from './platform/price-book.js';
import { ConfigError } from './platform/errors.js';
import { AgentsRepository } from './modules/agents/repository.js';
import { SkillsRepository } from './modules/skills/repository.js';
import type { SkillsRepo } from './modules/skills/ports.js';
import { HttpUrlFetcher } from './adapters/http/url-fetcher.js';
import { ConventionsRepository } from './modules/conventions/repository.js';
import type { ConventionsRepo } from './modules/conventions/ports.js';
import type { RepoIntel } from './modules/repo-intel/types.js';
import { RepoIntelService } from './modules/repo-intel/service.js';
import { DepCruiseGraph } from './adapters/depgraph/index.js';
import { TiktokenTokenizer } from './adapters/tokenizer/index.js';
import { astGrepCodeParser } from './adapters/astgrep/index.js';
import { SettingsRepository } from './modules/settings/repository.js';
import { IntentRepository } from './modules/reviews/repository/intent.repo.js';
import { SmartDiffRepository } from './modules/reviews/repository/smart-diff.repo.js';
import { RunResultRepository } from './modules/reviews/repository/run-result.repo.js';
import { BriefRepository } from './modules/reviews/repository/brief.repo.js';
import { ReviewRepository } from './modules/reviews/repository.js';
import { ReviewRunExecutor } from './modules/reviews/run-executor.js';
import { LearningRepository } from './modules/reviews/repository/learning.repo.js';
import { MultiRunCoordinator } from './modules/reviews/multi-run.js';
import { MultiReviewSource } from './modules/reviews/multi-source.js';
import type {
  BriefDeps,
  BriefRepo,
  IntentRepo,
  LearningRepo,
  RunResultRepo,
  SmartDiffRepo,
} from './modules/reviews/ports.js';
import { BlastRepository } from './modules/blast/repository.js';
import { BlastService } from './modules/blast/service.js';
import type { BlastRepo } from './modules/blast/ports.js';
import { OnboardingTourRepository } from './modules/onboarding-tour/repository.js';
import type { OnboardingTourRepo } from './modules/onboarding-tour/ports.js';
import { ProjectContextRepository } from './modules/project-context/repository.js';
import type { ProjectContextRepo, RunDocumentResolver } from './modules/project-context/ports.js';
import { EvalRepository } from './modules/eval/repository.js';
import type { EvalRepo } from './modules/eval/ports.js';
import { MultiAgentRepository } from './modules/multi-agent/repository.js';
import type { MultiAgentRepo } from './modules/multi-agent/ports.js';
import { CiRepository } from './modules/ci/repository.js';
import type { CiRepo } from './modules/ci/ports.js';
import { PerformanceRepository } from './modules/performance/repository.js';
import type { PerformanceRepo } from './modules/performance/ports.js';
import { ProjectContextService } from './modules/project-context/service.js';
import { PullsRepository } from './modules/pulls/repository.js';
import type { PullLookupRepo, PullRefreshRepo } from './modules/pulls/ports.js';
import { FileRunnerBundle } from './adapters/ci/runner-bundle.js';
import type {
  AbortableGitClient,
  CiGitHub,
  ClosingIssueReader,
  CodeParser,
  CommittedFileReader,
  DefaultBranchReader,
  DepGraph,
  FeatureModelSettings,
  GitRefReader,
  RepoSnapshotReader,
  RunnerBundle,
  Tokenizer,
  UrlFetcher,
} from './platform/ports.js';
import { GitCommittedFileReader } from './adapters/git/committed-files.js';
import { GitRepoSnapshotReader } from './adapters/git/snapshot.js';

/** Used when a test injects a `GitClient` mock but no ref reader: no document is ever found, no disk is read. */
const NO_REF_READER: GitRefReader = { readFileAtRef: async () => null };
/** Used when a test injects a `GitClient` mock but no committed-file reader: there is no clone to read. */
const NO_COMMITTED_FILES: CommittedFileReader = { readCommitted: async () => null };
/** Used when a test injects a `GitClient` mock but no snapshot reader: there is no clone to read. */
const NO_SNAPSHOTS: RepoSnapshotReader = {
  headCommit: async () => null,
  listFiles: async () => [],
  readFiles: async () => new Map(),
  touchCounts: async () => new Map(),
};
/** Used when a test injects a `GitClient` mock but no default-branch reader: GitHub's branch cannot be told. */
const NO_DEFAULT_BRANCH: DefaultBranchReader = { remoteDefaultBranch: async () => null };
/** Used when a test injects a `GitHubClient` mock but no closing-issue reader: GitHub reports none. */
const NO_CLOSING_ISSUES: ClosingIssueReader = { closingIssueRefs: async () => [] };

/**
 * DI container. One per app instance. Holds config, db, the JobRunner,
 * the SSE bus, and lazily-constructed adapters resolved through SecretsProvider.
 *
 * Tests construct a container with `overrides` to inject mock adapters; the
 * Services depend on these interfaces, not the concrete classes.
 */
/** Deadline of the one request of `llmOnce` (headers and body), ms. */
const ONCE_DEADLINE_MS = 90_000;
/** A multi-agent run is closed this long after its start, shared preparation included. */
const MULTI_RUN_DEADLINE_MS = 600_000;

export interface ContainerOverrides {
  secrets?: SecretsProvider;
  auth?: AuthProvider;
  github?: GitHubClient;
  git?: GitClient;
  codeIndex?: CodeIndex;
  embedder?: Embedder;
  /** Pre-built providers by id (skip key lookup). */
  llm?: Partial<Record<'openai' | 'anthropic' | 'openrouter', LLMProvider>>;
  /** Transport of `llmOnce` (tests inject a fake); `llmOnce` ignores `llm`. */
  llmFetch?: typeof fetch;
  /** repo-intel facade (T1.1+) — tests inject mock RepoIntel implementations. */
  repoIntel?: RepoIntel;
  /** repo-intel T3 adapters — only the indexer pipeline reads these. */
  depgraph?: DepGraph;
  tokenizer?: Tokenizer;
  /** Source parser (ast-grep by default) — the indexer and the repo-intel facade read it. */
  codeParser?: CodeParser;
  /** Skills persistence — tests inject an in-memory port. */
  skills?: SkillsRepo;
  /** Downloads for "Import skill from URL" — tests inject a fake. */
  urlFetcher?: UrlFetcher;
  /** Conventions persistence — tests inject an in-memory port. */
  conventions?: ConventionsRepo;
  /** Reads a file at a commit (intent layer documents) — tests inject an in-memory reader. */
  gitRefReader?: GitRefReader;
  /** Reads committed files of a clone at HEAD (project context) — tests inject an in-memory reader. */
  committedFiles?: CommittedFileReader;
  /** Reads one commit of a clone (onboarding tour) — tests inject an in-memory reader. */
  repoSnapshots?: RepoSnapshotReader;
  /** The remote's default branch (sync) — tests inject a fixed answer. */
  defaultBranchReader?: DefaultBranchReader;
  /** GitHub's closing-issue links for a PR (intent layer) — tests inject a fixed answer. */
  closingIssues?: ClosingIssueReader;
  /** Per-workspace feature model overrides — tests inject an in-memory port. */
  featureModels?: FeatureModelSettings;
  /** Intent layer persistence — tests inject an in-memory port. */
  intents?: IntentRepo;
  /** Smart Diff persistence — tests inject an in-memory port. */
  smartDiff?: SmartDiffRepo;
  /** Run-result persistence — tests inject an in-memory port. */
  runResults?: RunResultRepo;
  /** Blast-radius persistence (`pull_requests`, `pr_files`) — tests inject an in-memory port. */
  blast?: BlastRepo;
  /** Read-only PR lookup by number — tests inject an in-memory port. */
  pullLookup?: PullLookupRepo;
  /** PR brief persistence (`pr_brief` and the facts it reads) — tests inject an in-memory port. */
  briefs?: BriefRepo;
  /** The refresh of a PR from GitHub, written as one unit (PR brief) — tests inject an in-memory port. */
  pullRefresh?: PullRefreshRepo;
  /** The blast-radius map of a PR as the PR brief reads it — tests inject a fixed answer. */
  blastView?: BriefDeps['blastView'];
  /** Onboarding-tour persistence (`onboarding`, `jobs`) — tests inject an in-memory port. */
  onboardingTours?: OnboardingTourRepo;
  /** Project-context persistence (attached sets) — tests inject an in-memory port. */
  projectContextRepo?: ProjectContextRepo;
  /** Eval pipeline persistence (cases, runs, results) — tests inject an in-memory port. */
  evalRepo?: EvalRepo;
  /** Multi-agent review persistence - tests inject an in-memory port. */
  multiAgent?: MultiAgentRepo;
  /** Deadline of a multi-agent run, ms - tests shorten it. */
  multiRunDeadlineMs?: number;
  /** Learn persistence (a finding with its context, `memory`) - tests inject an in-memory port. */
  learnings?: LearningRepo;
  /** Documents of a review run - tests inject a fixed answer. */
  projectContext?: RunDocumentResolver;
  /** GitHub as the CI export and ingest use it - tests inject a fake. */
  ciGitHub?: CiGitHub;
  /** The bundled agent-runner - tests inject a fixed text. */
  runnerBundle?: RunnerBundle;
  /** CI installations and runs - tests inject an in-memory port. */
  ciRepo?: CiRepo;
  /** Stored runs and decisions for Stats and Agent Performance - tests inject an in-memory port. */
  performanceRepo?: PerformanceRepo;
}

export class Container {
  readonly config: AppConfig;
  readonly db: Db;
  readonly secrets: SecretsProvider;
  readonly auth: AuthProvider;
  readonly jobs: JobRunner;
  readonly runBus: RunBus;

  private _git?: SimpleGitClient;
  private _github?: OctokitGitHubClient;
  private _committedFiles?: CommittedFileReader;
  private _repoSnapshots?: RepoSnapshotReader;
  private _featureModels?: FeatureModelSettings;
  private _intents?: IntentRepo;
  private _smartDiff?: SmartDiffRepo;
  private _runResults?: RunResultRepo;
  private _blast?: BlastRepo;
  private _pullLookup?: PullLookupRepo;
  private _briefs?: BriefRepo;
  private _pullRefresh?: PullRefreshRepo;
  private _blastView?: BriefDeps['blastView'];
  private _onboardingTours?: OnboardingTourRepo;
  private _projectContextRepo?: ProjectContextRepo;
  private _evalRepo?: EvalRepo;
  private _multiAgent?: MultiAgentRepo;
  private _multiRuns?: MultiRunCoordinator;
  private _learnings?: LearningRepo;
  private _ciRepo?: CiRepo;
  private _performanceRepo?: PerformanceRepo;
  private _projectContext?: ProjectContextService;
  private _codeIndex?: CodeIndex;
  private _embedder?: Embedder;
  private llmCache = new Map<string, LLMProvider>();

  // Shared repository for a cross-cutting entity (agents). Constructed here, in
  // the composition root, so consuming modules use `container.agentsRepo`
  // instead of reaching into another module's folder.
  private _agentsRepo?: AgentsRepository;
  private _skills?: SkillsRepo;
  private _urlFetcher?: UrlFetcher;
  private _conventions?: ConventionsRepo;
  private _repoIntel?: RepoIntel;
  private _depgraph?: DepGraph;
  private _tokenizer?: Tokenizer;
  private _priceBook?: PriceBook;

  constructor(config: AppConfig, db: Db, private overrides: ContainerOverrides = {}) {
    this.config = config;
    this.db = db;
    this.secrets = overrides.secrets ?? new LocalSecretsProvider(config.secretsPath);
    this.auth = overrides.auth ?? new LocalNoAuthProvider(db);
    this.runBus = runBus;
    this.jobs = new JobRunner(db);
  }

  get git(): AbortableGitClient {
    if (this.overrides.git) return this.overrides.git;
    return this.simpleGit;
  }

  /** The one real git adapter: it is both the `GitClient` and the `GitRefReader`. */
  private get simpleGit(): SimpleGitClient {
    this._git ??= new SimpleGitClient(this.config.cloneDir, {
      getToken: () => this.secrets.get('GITHUB_TOKEN'),
    });
    return this._git;
  }

  /** File-at-commit reads for the intent layer. */
  get gitRefReader(): GitRefReader {
    if (this.overrides.gitRefReader) return this.overrides.gitRefReader;
    if (this.overrides.git) return NO_REF_READER;
    return this.simpleGit;
  }

  /** Committed documents of a clone (project context). */
  get committedFiles(): CommittedFileReader {
    if (this.overrides.committedFiles) return this.overrides.committedFiles;
    if (this.overrides.git) return NO_COMMITTED_FILES;
    return (this._committedFiles ??= new GitCommittedFileReader());
  }

  /** One commit of a clone: tree, files, history (onboarding tour). */
  get repoSnapshots(): RepoSnapshotReader {
    if (this.overrides.repoSnapshots) return this.overrides.repoSnapshots;
    if (this.overrides.git) return NO_SNAPSHOTS;
    return (this._repoSnapshots ??= new GitRepoSnapshotReader());
  }

  /** The real default branch of the remote, asked on a sync only. */
  get defaultBranchReader(): DefaultBranchReader {
    if (this.overrides.defaultBranchReader) return this.overrides.defaultBranchReader;
    if (this.overrides.git) return NO_DEFAULT_BRANCH;
    return this.simpleGit;
  }

  /** Persistence of the intent layer (`pr_intent` and the PR facts it reads). */
  get intents(): IntentRepo {
    if (this.overrides.intents) return this.overrides.intents;
    return (this._intents ??= new IntentRepository(this.db));
  }

  /** Read side of Smart Diff (`pr_files`, reviews and findings of a PR). */
  get smartDiff(): SmartDiffRepo {
    if (this.overrides.smartDiff) return this.overrides.smartDiff;
    return (this._smartDiff ??= new SmartDiffRepository(this.db));
  }

  /** Read side of the run-result endpoint (`agent_runs`, reviews and findings of a run). */
  get runResults(): RunResultRepo {
    if (this.overrides.runResults) return this.overrides.runResults;
    return (this._runResults ??= new RunResultRepository(this.db));
  }

  /** Read side of the blast-radius endpoint (`pull_requests`, `pr_files`). */
  get blast(): BlastRepo {
    if (this.overrides.blast) return this.overrides.blast;
    return (this._blast ??= new BlastRepository(this.db));
  }

  /** Read-only PR lookup by repo + number (never syncs with GitHub). */
  get pullLookup(): PullLookupRepo {
    if (this.overrides.pullLookup) return this.overrides.pullLookup;
    return (this._pullLookup ??= new PullsRepository(this.db));
  }

  /** Stored brief and the facts the PR brief reads (`pr_brief`, `pr_files`, reviews, `pr_intent`). */
  get briefs(): BriefRepo {
    if (this.overrides.briefs) return this.overrides.briefs;
    return (this._briefs ??= new BriefRepository(this.db));
  }

  /** The refresh of a PR from GitHub as one transaction (files, commits, head commit, title). */
  get pullRefresh(): PullRefreshRepo {
    if (this.overrides.pullRefresh) return this.overrides.pullRefresh;
    return (this._pullRefresh ??= new PullsRepository(this.db));
  }

  /** The blast-radius map of a PR (a facade over the blast use case). */
  get blastView(): BriefDeps['blastView'] {
    if (this.overrides.blastView) return this.overrides.blastView;
    return (this._blastView ??= new BlastService(this));
  }

  /** Stored tour and clone-job state of the onboarding tour. */
  get onboardingTours(): OnboardingTourRepo {
    if (this.overrides.onboardingTours) return this.overrides.onboardingTours;
    return (this._onboardingTours ??= new OnboardingTourRepository(this.db));
  }

  /** Attached document sets of agents and skills (`*_context_documents`). */
  get projectContextRepo(): ProjectContextRepo {
    if (this.overrides.projectContextRepo) return this.overrides.projectContextRepo;
    return (this._projectContextRepo ??= new ProjectContextRepository(this.db));
  }

  /** Cases, runs and results of the eval pipeline. */
  get evalRepo(): EvalRepo {
    if (this.overrides.evalRepo) return this.overrides.evalRepo;
    return (this._evalRepo ??= new EvalRepository(this.db));
  }

  /** Parent runs, estimates and reading of the multi-agent review. */
  get multiAgent(): MultiAgentRepo {
    if (this.overrides.multiAgent) return this.overrides.multiAgent;
    return (this._multiAgent ??= new MultiAgentRepository(this.db));
  }

  /** A finding with its context and the learnings made from findings (`memory`). */
  get learnings(): LearningRepo {
    if (this.overrides.learnings) return this.overrides.learnings;
    return (this._learnings ??= new LearningRepository(this.db));
  }

  /** The open runs of multi-agent reviews. One per app: Stop must find what a start registered. */
  get multiRuns(): MultiRunCoordinator {
    if (!this._multiRuns) {
      const runs = new ReviewRepository(this.db);
      this._multiRuns = new MultiRunCoordinator({
        source: new MultiReviewSource({
          reviews: runs,
          agents: this.agentsRepo,
          runner: new ReviewRunExecutor(this, runs, this.agentsRepo),
        }),
        runs,
        runBus: this.runBus,
        deadlineMs: this.overrides.multiRunDeadlineMs ?? MULTI_RUN_DEADLINE_MS,
      });
    }
    return this._multiRuns;
  }

  /** CI installations and the runs read back from GitHub. */
  get ciRepo(): CiRepo {
    if (this.overrides.ciRepo) return this.overrides.ciRepo;
    return (this._ciRepo ??= new CiRepository(this.db));
  }

  /** Stored runs and decisions, read by the Stats tab and Agent Performance. */
  get performanceRepo(): PerformanceRepo {
    if (this.overrides.performanceRepo) return this.overrides.performanceRepo;
    return (this._performanceRepo ??= new PerformanceRepository(this.db));
  }

  /** The documents of a review run (project context). One service serves the routes and the runs. */
  get projectContext(): RunDocumentResolver {
    if (this.overrides.projectContext) return this.overrides.projectContext;
    return (this._projectContext ??= new ProjectContextService(this));
  }

  /** Per-workspace feature model overrides, read from the settings table. */
  get featureModels(): FeatureModelSettings {
    if (this.overrides.featureModels) return this.overrides.featureModels;
    return (this._featureModels ??= new SettingsRepository(this.db));
  }

  get agentsRepo(): AgentsRepository {
    return (this._agentsRepo ??= new AgentsRepository(this.db));
  }

  get skills(): SkillsRepo {
    if (this.overrides.skills) return this.overrides.skills;
    return (this._skills ??= new SkillsRepository(this.db));
  }

  get urlFetcher(): UrlFetcher {
    if (this.overrides.urlFetcher) return this.overrides.urlFetcher;
    return (this._urlFetcher ??= new HttpUrlFetcher());
  }

  get conventions(): ConventionsRepo {
    if (this.overrides.conventions) return this.overrides.conventions;
    return (this._conventions ??= new ConventionsRepository(this.db));
  }

  get codeIndex(): CodeIndex {
    if (this.overrides.codeIndex) return this.overrides.codeIndex;
    this._codeIndex ??= new RipgrepCodeIndex(this.git);
    return this._codeIndex;
  }

  /**
   * The repo-intel facade (T1.1). All higher-level features (reviews,
   * blast/onboarding migrations, phantom-gate) code against this interface.
   * Tests inject a mock via `ContainerOverrides.repoIntel`.
   */
  get repoIntel(): RepoIntel {
    if (this.overrides.repoIntel) return this.overrides.repoIntel;
    this._repoIntel ??= new RepoIntelService(this);
    return this._repoIntel;
  }

  /** Import-graph builder (dependency-cruiser). T3 indexer pipeline only. */
  get depgraph(): DepGraph {
    if (this.overrides.depgraph) return this.overrides.depgraph;
    this._depgraph ??= new DepCruiseGraph();
    return this._depgraph;
  }

  /** Token counter (js-tiktoken) for the repo-map budget search. */
  get tokenizer(): Tokenizer {
    if (this.overrides.tokenizer) return this.overrides.tokenizer;
    this._tokenizer ??= new TiktokenTokenizer();
    return this._tokenizer;
  }

  /** In-memory TS/JS source parser (ast-grep). */
  get codeParser(): CodeParser {
    return this.overrides.codeParser ?? astGrepCodeParser;
  }

  /**
   * Live OpenRouter pricing for cost attribution. The lister builds a bare
   * OpenRouter provider just for `/models` (no estimator needed) and degrades to
   * `[]` when no key is configured; the static `estimateCost` table is the
   * fallback for OpenAI/Anthropic and a cold/cold-failed cache.
   */
  get priceBook(): PriceBook {
    this._priceBook ??= new PriceBook(async () => {
      try {
        const key = await this.secrets.get('OPENROUTER_API_KEY');
        if (!key) return [];
        return await new OpenRouterProvider(key).listModels();
      } catch {
        return [];
      }
    }, estimateCost);
    return this._priceBook;
  }

  async github(): Promise<GitHubClient> {
    if (this.overrides.github) return this.overrides.github;
    return this.octokitClient();
  }

  /** GitHub for the CI module: the same Octokit client. Throws `ConfigError` without a token. */
  async ciGitHub(): Promise<CiGitHub> {
    if (this.overrides.ciGitHub) return this.overrides.ciGitHub;
    return this.octokitClient();
  }

  get runnerBundle(): RunnerBundle {
    return this.overrides.runnerBundle ?? new FileRunnerBundle();
  }

  /**
   * GitHub's closing-issue links for a PR (intent layer). Backed by the same
   * Octokit client as `github()`; a test that injects a `GitHubClient` mock gets a
   * reader that reports none, so no real Octokit is ever created for it. Throws
   * `ConfigError` when no token is configured.
   */
  async closingIssues(): Promise<ClosingIssueReader> {
    if (this.overrides.closingIssues) return this.overrides.closingIssues;
    if (this.overrides.github) return NO_CLOSING_ISSUES;
    return this.octokitClient();
  }

  private async octokitClient(): Promise<OctokitGitHubClient> {
    if (this._github) return this._github;
    const token = await this.secrets.get('GITHUB_TOKEN');
    if (!token) throw new ConfigError('GITHUB_TOKEN is not configured');
    this._github = new OctokitGitHubClient(token);
    return this._github;
  }

  /** Resolve an LLM provider by id; constructs from the secret key, cached. */
  async llm(id: 'openai' | 'anthropic' | 'openrouter'): Promise<LLMProvider> {
    const injected = this.overrides.llm?.[id];
    if (injected) return injected;
    const cached = this.llmCache.get(id);
    if (cached) return cached;
    const provider = await this.buildLlm(id);
    this.llmCache.set(id, provider);
    return provider;
  }

  /**
   * A provider that can send exactly ONE request (AC-34): a new instance per
   * call (a new key applies at once), every retry layer 0, a deadline of 90 s
   * for the whole request, static cost table. `requests()` counts what was sent.
   * Ignores `overrides.llm`. Throws `ConfigError` without a key.
   */
  async llmOnce(
    id: 'openai' | 'anthropic' | 'openrouter',
  ): Promise<{ provider: LLMProvider; requests(): number }> {
    const secretName =
      id === 'openai' ? 'OPENAI_API_KEY' : id === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'OPENROUTER_API_KEY';
    const key = await this.secrets.get(secretName);
    if (!key) throw new ConfigError(`${secretName} is not configured`);
    const once = singleDispatch(this.overrides.llmFetch ?? globalThis.fetch);
    const timeoutMs = ONCE_DEADLINE_MS;
    let provider: LLMProvider;
    if (id === 'openai') {
      provider = new OpenAIProvider(key, { fetch: once.fetch, timeoutMs, retry: { retries: 0 } });
    } else if (id === 'anthropic') {
      provider = new AnthropicProvider(key, { fetch: once.fetch, timeoutMs, retry: { retries: 0 } });
    } else {
      provider = new OpenRouterProvider(key, {
        fetch: once.fetch,
        timeoutMs,
        deadlineMs: timeoutMs,
        maxRetries: 0,
        estimateCost,
      });
    }
    return { provider, requests: once.requests };
  }

  /**
   * S11 (security hardening) — a provider built from a CANDIDATE key,
   * neither read from nor written to the secrets store and not cached. Used
   * by "Test connection" so a typo is verified before it can overwrite a
   * working key.
   */
  async llmWithKey(id: 'openai' | 'anthropic' | 'openrouter', key: string): Promise<LLMProvider> {
    const injected = this.overrides.llm?.[id];
    if (injected) return injected;
    return this.buildLlm(id, key);
  }

  /** S11 — a GitHub client for a candidate token, not persisted or cached. */
  githubWithToken(token: string): GitHubClient {
    return this.overrides.github ?? new OctokitGitHubClient(token);
  }

  private async buildLlm(
    id: 'openai' | 'anthropic' | 'openrouter',
    keyOverride?: string,
  ): Promise<LLMProvider> {
    if (id === 'openai') {
      const key = keyOverride ?? (await this.secrets.get('OPENAI_API_KEY'));
      if (!key) throw new ConfigError('OPENAI_API_KEY is not configured');
      return new OpenAIProvider(key);
    }
    if (id === 'openrouter') {
      // Single OpenRouter provider lives in reviewer-core (shared with the CI
      // runner); inject the PriceBook so cost attribution uses LIVE OpenRouter
      // prices (with the static table as a fallback) rather than a hardcoded one.
      const key = keyOverride ?? (await this.secrets.get('OPENROUTER_API_KEY'));
      if (!key) throw new ConfigError('OPENROUTER_API_KEY is not configured');
      return new OpenRouterProvider(key, {
        estimateCost: (model, tokensIn, tokensOut) =>
          this.priceBook.estimate(model, tokensIn, tokensOut),
      });
    }
    const key = keyOverride ?? (await this.secrets.get('ANTHROPIC_API_KEY'));
    if (!key) throw new ConfigError('ANTHROPIC_API_KEY is not configured');
    return new AnthropicProvider(key);
  }

  async embedder(): Promise<Embedder> {
    // Injected embedders (tests) always win. Otherwise embeddings are gated by
    // config: when disabled we throw BEFORE constructing the OpenAI client, so
    // the app makes ZERO OpenAI requests. All callers wrap this in try/catch and
    // degrade gracefully (memory/RAG simply returns no hits).
    if (this.overrides.embedder) return this.overrides.embedder;
    if (!this.config.embeddingsEnabled) {
      throw new ConfigError('Embeddings are disabled (set EMBEDDINGS_ENABLED=true to enable memory/RAG)');
    }
    if (this._embedder) return this._embedder;
    const openai = await this.llm('openai');
    this._embedder = new OpenAIEmbedder(openai);
    return this._embedder;
  }

  /**
   * Drop cached provider clients so the next resolve picks up changed secrets.
   * Call after persisting a new API key/PAT via SecretsProvider.set.
   */
  invalidateSecretCaches(): void {
    this.llmCache.clear();
    this._github = undefined;
    this._embedder = undefined;
  }
}
