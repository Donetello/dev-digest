import { FEATURE_MODELS, type OnboardingReason, type OnboardingTour, type OnboardingTourState } from '@devdigest/shared';
import { AppError, ConfigError, NotFoundError } from '../../platform/errors.js';
import { parseComposeServices } from '../../platform/compose-file.js';
import { withTimeout } from '../../platform/resilience.js';
import { unusableAnswerUsage } from '../../platform/structured.js';
import type { SnapshotFile } from '../../platform/ports.js';
import { TOUR_SCHEMA_NAME, TourAnswer, asSkeleton, withAnswer } from './domain/answer.js';
import { COMPOSE_FILES, rootFilesToRead } from './domain/commands.js';
import { basisOf, buildFacts, filesToSearch, type FactsInput, type TourFacts } from './domain/facts.js';
import { buildTourMessages } from './domain/prompt.js';
import { nextRecord } from './domain/record.js';
import { inTree, mainLanguage as mainLanguageOf } from './domain/tree.js';
import type { Log, OnboardingTourDeps } from './ports.js';

/** Limits of A-2: the facts, the model, and the size of a file that is read. */
const FACTS_TIMEOUT_MS = 30_000;
const MODEL_TIMEOUT_MS = 90_000;
const MAX_FILE_BYTES = 256 * 1024;

interface Usage {
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
}

/** Usage absent or 0/0 means "the provider reported none" (A-6). */
function reported(usage: Usage | null): Usage | null {
  if (usage === null || (usage.tokensIn === 0 && usage.tokensOut === 0)) return null;
  return usage;
}

/** What the generation has to show for itself when it ends. */
type Plan =
  | { type: 'full'; facts: TourFacts; answer: TourAnswer; treeFiles: string[]; commit: string }
  | { type: 'skeleton'; facts: TourFacts; reason: OnboardingReason; treeFiles: string[]; commit: string }
  | { type: 'internal' };

interface Ended {
  repoId: string;
  startedAt: number;
  provider: string | null;
  model: string | null;
  modelRequests: number;
  usage: Usage | null;
  plan: Plan;
}

interface Gathered {
  commit: string;
  facts: TourFacts;
  readme: string | null;
  treeFiles: string[];
}

/**
 * The onboarding tour of a repository: starts a generation in the background of the process, runs it
 * (facts from one commit, at most one model request) and stores the result. Nothing that comes from the
 * repository or the provider (README, TODO lines, values, answers, error messages) is ever logged.
 */
export class OnboardingTourService {
  /** Repositories with a generation in this process; empty after a restart (AC-14). */
  private readonly running = new Set<string>();

  constructor(
    private readonly deps: OnboardingTourDeps,
    private readonly log?: Log,
  ) {}

  /** Resolves when the generation has started (it is not awaited). */
  async start(workspaceId: string, repoId: string): Promise<void> {
    const repo = await this.deps.onboardingTours.getRepo(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repository not found');
    if (this.running.has(repoId)) return;
    const head = repo.clonePath ? await this.deps.repoSnapshots.headCommit(repo.clonePath) : null;
    if (repo.clonePath === null || head === null) {
      throw new AppError('repo_not_cloned', 'The repository has no clone yet. Clone it first.', 409);
    }
    // check and add with no await in between: two requests at once start one generation
    if (this.running.has(repoId)) return;
    this.running.add(repoId);
    void this.run(workspaceId, repoId, repo.clonePath);
  }

  async state(workspaceId: string, repoId: string): Promise<OnboardingTourState> {
    const repo = await this.deps.onboardingTours.getRepo(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repository not found');
    const head = repo.clonePath ? await this.deps.repoSnapshots.headCommit(repo.clonePath) : null;
    const record = await this.deps.onboardingTours.read(repoId);
    const hasClone = head !== null;
    const repoState = hasClone ? 'ready' : (await this.deps.onboardingTours.cloneJobActive(repoId)) ? 'cloning' : 'clone_failed';
    const tour = record?.tour ?? null;
    return {
      repo_state: repoState,
      generating: this.running.has(repoId),
      outdated: hasClone && tour !== null && tour.commit !== head,
      last_failure: record?.last_failure ?? null,
      last_generation: record?.last_generation ?? null,
      tour,
    };
  }

  // ---- the generation ------------------------------------------------------

  /** Never rejects. */
  private async run(workspaceId: string, repoId: string, clonePath: string): Promise<void> {
    const ended: Ended = {
      repoId,
      startedAt: Date.now(),
      provider: null,
      model: null,
      modelRequests: 0,
      usage: null,
      plan: { type: 'internal' },
    };
    try {
      try {
        await this.generate(workspaceId, clonePath, ended);
      } catch {
        ended.plan = { type: 'internal' };
      }
      await this.finish(ended);
    } catch {
      // the log line itself failed: nothing more can be done
    } finally {
      this.running.delete(repoId);
    }
  }

  private async generate(workspaceId: string, clonePath: string, ended: Ended): Promise<void> {
    const choice = await this.deps.featureModels.featureModelOverride(workspaceId, 'onboarding');
    const registry = FEATURE_MODELS.find((f) => f.id === 'onboarding');
    if (!choice && !registry) throw new Error('MissingFeatureModel');
    const provider = choice?.provider ?? registry!.defaultProvider;
    const model = choice?.model ?? registry!.defaultModel;
    ended.provider = provider;
    ended.model = model;

    const gathered = await withTimeout(this.gather(ended.repoId, clonePath), FACTS_TIMEOUT_MS);
    const { commit, facts, readme, treeFiles } = gathered;
    if (facts.basis === 'none') {
      ended.plan = { type: 'skeleton', facts, reason: 'no_index', treeFiles, commit };
      return;
    }

    let once: Awaited<ReturnType<OnboardingTourDeps['llmOnce']>>;
    try {
      once = await this.deps.llmOnce(provider);
    } catch (err) {
      if (err instanceof ConfigError) {
        ended.plan = { type: 'skeleton', facts, reason: 'no_key', treeFiles, commit };
        return;
      }
      throw err;
    }

    try {
      const res = await withTimeout(
        once.provider.completeStructured({
          model,
          schema: TourAnswer,
          schemaName: TOUR_SCHEMA_NAME,
          messages: buildTourMessages(facts, readme),
          temperature: 0,
          timeoutMs: MODEL_TIMEOUT_MS,
          maxRetries: 0,
        }),
        MODEL_TIMEOUT_MS,
      );
      ended.modelRequests = once.requests();
      ended.usage = reported({ tokensIn: res.tokensIn, tokensOut: res.tokensOut, costUsd: res.costUsd });
      ended.plan = { type: 'full', facts, answer: res.data, treeFiles, commit };
    } catch (err) {
      ended.modelRequests = once.requests();
      const unusable = unusableAnswerUsage(err);
      ended.usage = reported(unusable);
      const reason: OnboardingReason =
        unusable !== null ? 'invalid_output' : err instanceof Error && err.name === 'TimeoutError' ? 'timeout' : 'model_error';
      ended.plan = { type: 'skeleton', facts, reason, treeFiles, commit };
    }
  }

  /** Everything that code decides, read from the one commit at HEAD (F-1 to F-12). */
  private async gather(repoId: string, clonePath: string): Promise<Gathered> {
    const snapshots = this.deps.repoSnapshots;
    const commit = await snapshots.headCommit(clonePath);
    if (commit === null) throw new Error('NoCommit');
    const files = (await snapshots.listFiles(clonePath, commit)).filter((f) => inTree(f.path));
    const paths = files.map((f) => f.path);
    const bySnapshotPath = new Map<string, SnapshotFile>(files.map((f) => [f.path, f]));
    const pick = (wanted: readonly string[]): SnapshotFile[] =>
      wanted.flatMap((p) => {
        const f = bySnapshotPath.get(p);
        return f ? [f] : [];
      });

    const rootFiles = await snapshots.readFiles(clonePath, pick(rootFilesToRead(paths)), MAX_FILE_BYTES);
    const composeText = COMPOSE_FILES.map((n) => rootFiles.get(n)).find((t) => t !== undefined);
    const services = composeText === undefined ? [] : parseComposeServices(composeText);

    const index = await this.deps.repoIntel.getIndexGraph(repoId);
    const main = mainLanguageOf(paths);
    const graph: FactsInput['graph'] = {
      ranks: new Map(index.ranks.map((r) => [r.path, r.pagerank])),
      edges: index.edges,
      routes: new Map(index.routes.map((r) => [r.path, r.count])),
      declaring: new Set(index.declaring),
      touches: new Map(),
    };
    const basis = basisOf(main, graph);
    if (basis === 'import_graph') graph.touches = await snapshots.touchCounts(clonePath, commit);

    const base = { paths, basis, graph, rootFiles, services };
    const texts = await snapshots.readFiles(clonePath, pick(filesToSearch(base)), MAX_FILE_BYTES);
    const facts = buildFacts({ ...base, texts });
    return {
      commit,
      facts,
      readme: facts.readmePath === null ? null : (rootFiles.get(facts.readmePath) ?? null),
      treeFiles: paths,
    };
  }

  /** Stores the result, then writes the one log line; also when both saves failed. */
  private async finish(ended: Ended): Promise<void> {
    const at = new Date().toISOString();
    const generation = {
      at,
      model_requests: ended.modelRequests,
      tokens_in: ended.usage?.tokensIn ?? null,
      tokens_out: ended.usage?.tokensOut ?? null,
      cost_usd: ended.usage?.costUsd ?? null,
    };

    let result: OnboardingTour | 'internal' = 'internal';
    try {
      const plan = ended.plan;
      if (plan.type === 'full') result = withAnswer(plan.facts, plan.answer, plan.treeFiles, { commit: plan.commit, generatedAt: at });
      else if (plan.type === 'skeleton') result = asSkeleton(plan.facts, plan.reason, { commit: plan.commit, generatedAt: at });
    } catch {
      result = 'internal';
    }

    const repo = this.deps.onboardingTours;
    try {
      const stored = await repo.read(ended.repoId);
      // false: the repository is gone, nothing is written (A-9)
      if (!(await repo.save(ended.repoId, nextRecord(stored, { generation, result })))) result = 'internal';
    } catch {
      result = 'internal';
      try {
        const stored = await repo.read(ended.repoId);
        await repo.save(ended.repoId, nextRecord(stored, { generation, result: 'internal' }));
      } catch {
        // both saves failed: the log line still says what happened
      }
    }

    this.log?.info(
      {
        repoId: ended.repoId,
        at,
        outcome: result === 'internal' ? 'failed' : result.kind,
        reason: result === 'internal' ? 'internal' : result.skeleton_reason,
        modelRequests: ended.modelRequests,
        provider: ended.provider,
        model: ended.model,
        tokensIn: generation.tokens_in,
        tokensOut: generation.tokens_out,
        costUsd: generation.cost_usd,
        durationMs: Date.now() - ended.startedAt,
      },
      'onboarding tour: generated',
    );
  }
}
