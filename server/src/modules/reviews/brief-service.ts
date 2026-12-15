import {
  FEATURE_MODELS,
  type BriefFailureReason,
  type BriefGap,
  type PrBrief,
  type PrBriefState,
  type PrDetail,
} from '@devdigest/shared';
import { unusableAnswerUsage } from '../../platform/structured.js';
import { withTimeout } from '../../platform/resilience.js';
import { ConfigError, NotFoundError } from '../../platform/errors.js';
import type { StoredIntent } from './domain.js';
import { BRIEF_SCHEMA_NAME, BriefAnswer, toBrief } from './domain/brief-answer.js';
import { buildBriefFacts, factGaps, type BriefIntentIn, type CommitDates } from './domain/brief-facts.js';
import { buildBriefMessages } from './domain/brief-prompt.js';
import { outdatedReasons } from './domain/brief-record.js';
import type { BriefDeps, BriefPull, IntentEvents, Log } from './ports.js';

/** Limits of the spec (NFR-3): GitHub 20 s, Intent 60 s, facts 10 s, the brief request 90 s. */
const GITHUB_TIMEOUT_MS = 20_000;
const INTENT_TIMEOUT_MS = 60_000;
const FACTS_TIMEOUT_MS = 10_000;
const MODEL_TIMEOUT_MS = 90_000;

const NOOP_EVENTS: IntentEvents = { info: () => undefined, tool: () => undefined, result: () => undefined };

/** The intent step: derives the Intent of a PR for a review, never throws. `IntentService` satisfies it. */
export interface IntentStep {
  deriveForReview(workspaceId: string, prId: string, events: IntentEvents): Promise<StoredIntent | undefined>;
}

/** What the brief request used; `null` tokens and cost mean "the provider reported none". */
interface Usage {
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
}

/** Usage absent or 0/0 means "the provider reported none". */
function reported(usage: Usage | null): Usage | null {
  if (usage === null || (usage.tokensIn === 0 && usage.tokensOut === 0)) return null;
  return usage;
}

/** What a generation knows about itself while it runs; the one log line is made of it. */
interface Ended {
  prId: string;
  startedAt: number;
  provider: string | null;
  model: string | null;
  briefRequests: number;
  usage: Usage | null;
  intent: 'derived' | 'reused' | 'missing';
  gaps: BriefGap[];
  findings: number;
  findingsOutdated: number;
  leftOut: number;
  failure: BriefFailureReason | null;
  brief: PrBrief | null;
}

/**
 * The PR brief: starts a generation in the background of the process, runs it (refresh from GitHub, the Intent,
 * facts, at most one brief request) and stores the result. A generation that ends without a brief keeps the brief
 * stored before. Nothing that comes from the PR, a finding, the model or a provider (titles, texts, error messages)
 * is ever logged.
 */
export class BriefService {
  /** PRs with a generation in this process; empty after a restart (AC-10). */
  private readonly running = new Set<string>();
  /** Reason and time of the last generation per PR that ended without a brief (AC-38); lives in memory. */
  private readonly failures = new Map<string, { reason: BriefFailureReason; at: string }>();

  constructor(
    private readonly deps: BriefDeps,
    private readonly intentStep: IntentStep,
    private readonly log?: Log,
  ) {}

  /** Resolves when the generation has started (it is not awaited). */
  async start(workspaceId: string, prId: string): Promise<void> {
    const pull = await this.deps.briefs.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    // check and add with no await in between: two requests at once start one generation
    if (this.running.has(prId)) return;
    this.running.add(prId);
    this.failures.delete(prId);
    void this.run(workspaceId, pull);
  }

  async state(workspaceId: string, prId: string): Promise<PrBriefState> {
    // before the reads: a generation that ends during them must not look like "not generating, no brief"
    const generating = this.running.has(prId);
    const lastFailure = this.failures.get(prId) ?? null;
    const pull = await this.deps.briefs.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    const stored = await this.deps.briefs.read(prId);
    let reasons: PrBriefState['outdated_reasons'] = [];
    if (stored) {
      const fresh = await this.deps.briefs.freshness(prId);
      reasons = outdatedReasons(stored, { headSha: pull.headSha, ...fresh });
    }
    return {
      generating,
      last_failure: lastFailure,
      outdated_reasons: reasons,
      brief: stored?.brief ?? null,
    };
  }

  // ---- the generation ------------------------------------------------------

  /** Never rejects. */
  private async run(workspaceId: string, pull: BriefPull): Promise<void> {
    const ended: Ended = {
      prId: pull.id,
      startedAt: Date.now(),
      provider: null,
      model: null,
      briefRequests: 0,
      usage: null,
      intent: 'missing',
      gaps: [],
      findings: 0,
      findingsOutdated: 0,
      leftOut: 0,
      failure: null,
      brief: null,
    };
    try {
      try {
        await this.generate(workspaceId, pull, ended);
      } catch {
        ended.brief = null;
        ended.failure = 'internal';
      }
      this.finish(ended);
    } catch {
      // the log line itself failed: nothing more can be done
    } finally {
      this.running.delete(pull.id);
    }
  }

  private async generate(workspaceId: string, pull: BriefPull, ended: Ended): Promise<void> {
    const choice = await this.deps.featureModels.featureModelOverride(workspaceId, 'risk_brief');
    const registry = FEATURE_MODELS.find((f) => f.id === 'risk_brief');
    if (!choice && !registry) throw new Error('MissingFeatureModel');
    const provider = choice?.provider ?? registry!.defaultProvider;
    const model = choice?.model ?? registry!.defaultModel;
    ended.provider = provider;
    ended.model = model;

    let once: Awaited<ReturnType<BriefDeps['llmOnce']>>;
    try {
      once = await this.deps.llmOnce(provider);
    } catch (err) {
      if (err instanceof ConfigError) {
        ended.failure = 'no_key';
        return;
      }
      throw err;
    }

    // 1. refresh from GitHub (AC-12, AC-13); a late answer is never written
    let detail: PrDetail | null = null;
    try {
      detail = await withTimeout(
        (async () => {
          const github = await this.deps.github();
          return github.getPullRequest(pull.repo, pull.number);
        })(),
        GITHUB_TIMEOUT_MS,
      );
    } catch {
      detail = null;
    }
    let commits: CommitDates | null = null;
    if (detail !== null) {
      if (!(await this.deps.pullRefresh.refreshFromGitHub(pull.id, detail))) throw new Error('PullGone');
      commits = { commits: detail.commits.map((c) => ({ sha: c.sha, committerDate: c.committer_date ?? null })) };
    }
    const refreshed = detail !== null;
    const afterRefresh = await this.deps.briefs.getPull(workspaceId, pull.id);
    if (!afterRefresh) throw new Error('PullGone');
    const headSha = detail?.head_sha ?? afterRefresh.headSha;

    const files = await this.deps.briefs.listFiles(pull.id);
    if (files.length === 0) {
      ended.failure = 'no_files';
      return;
    }

    // 2. the Intent of the head commit (AC-18 to AC-20)
    const intent = await this.intentOf(workspaceId, pull.id, headSha, ended);

    // 3. the facts (F-1 to F-6)
    const factsAt = new Date();
    const facts = await withTimeout(this.gatherFacts(workspaceId, pull.id, headSha, files, commits, intent, afterRefresh), FACTS_TIMEOUT_MS);
    const built = buildBriefMessages(facts);
    ended.findings = built.findings.length;
    ended.findingsOutdated = built.findings.filter((f) => f.outdated).length;
    ended.gaps = factGaps({
      intent: intent !== null,
      blastDegraded: facts.blast.degraded,
      refreshed,
      filesGiven: built.filesGiven,
      filesTotal: facts.filesTotal,
      findings: built.findings,
    });

    // 4. the one request (AC-23)
    let usage: Usage | null;
    let data: BriefAnswer;
    try {
      const res = await withTimeout(
        once.provider.completeStructured({
          model,
          schema: BriefAnswer,
          schemaName: BRIEF_SCHEMA_NAME,
          messages: built.messages,
          temperature: 0,
          timeoutMs: MODEL_TIMEOUT_MS,
          maxRetries: 0,
        }),
        MODEL_TIMEOUT_MS,
      );
      ended.briefRequests = once.requests();
      usage = reported({ tokensIn: res.tokensIn, tokensOut: res.tokensOut, costUsd: res.costUsd });
      data = res.data;
    } catch (err) {
      ended.briefRequests = once.requests();
      const unusable = unusableAnswerUsage(err);
      ended.usage = reported(unusable);
      if (unusable !== null) ended.failure = 'invalid_output';
      else ended.failure = err instanceof Error && err.name === 'TimeoutError' ? 'timeout' : 'model_error';
      return;
    }
    ended.usage = usage;

    // 5. check, cut, store (AC-24 to AC-31, AC-9)
    const paths = new Set(facts.files.slice(0, built.filesGiven).map((f) => f.path));
    const parts = toBrief(data, { paths, findings: built.findings });
    ended.leftOut = parts.leftOut;
    if (!parts.ok) {
      ended.failure = 'invalid_output';
      return;
    }
    const brief: PrBrief = {
      head_sha: headSha,
      generated_at: new Date().toISOString(),
      summary: parts.summary,
      risks: parts.risks,
      review_focus: parts.review_focus,
      gaps: ended.gaps,
      based_on: { intent: intent !== null, files: built.filesGiven, findings: built.findings.length },
      provider,
      model,
      tokens_in: usage?.tokensIn ?? null,
      tokens_out: usage?.tokensOut ?? null,
      cost_usd: usage?.costUsd ?? null,
    };
    // false: the PR is gone, nothing is written; a throw is `internal` too, the old brief stays
    if (!(await this.deps.briefs.save(pull.id, { brief, factsAt: factsAt.toISOString() }))) throw new Error('PullGone');
    ended.brief = brief;
  }

  /** The Intent of the head commit: the stored one, or a derived one; null with the gap when there is none (AC-18 to AC-20). */
  private async intentOf(workspaceId: string, prId: string, headSha: string, ended: Ended): Promise<BriefIntentIn | null> {
    const toIn = (s: StoredIntent): BriefIntentIn => ({
      intent: s.intent,
      inScope: s.inScope,
      outOfScope: s.outOfScope,
      confidence: s.confidence,
    });
    const stored = await this.deps.intents.get(prId);
    if (stored && stored.headSha === headSha) {
      ended.intent = 'reused';
      return toIn(stored);
    }
    try {
      const derived = await withTimeout(this.intentStep.deriveForReview(workspaceId, prId, NOOP_EVENTS), INTENT_TIMEOUT_MS);
      if (derived && derived.headSha === headSha) {
        ended.intent = 'derived';
        return toIn(derived);
      }
    } catch {
      // failed or too slow: the brief is made without it
    }
    ended.intent = 'missing';
    return null;
  }

  private async gatherFacts(
    workspaceId: string,
    prId: string,
    headSha: string,
    files: { path: string; additions: number; deletions: number }[],
    commits: CommitDates | null,
    intent: BriefIntentIn | null,
    fallback: BriefPull,
  ) {
    const [blast, reviews, pull] = await Promise.all([
      this.deps.blastView.get(workspaceId, prId),
      this.deps.briefs.listReviews(prId),
      this.deps.briefs.getPull(workspaceId, prId),
    ]);
    const now = pull ?? fallback;
    return buildBriefFacts({
      title: now.title,
      headSha,
      lastReviewedSha: now.lastReviewedSha,
      files,
      blast,
      reviews,
      intent,
      commits,
    });
  }

  /** Remembers a failure, then writes the one log line. */
  private finish(ended: Ended): void {
    const at = new Date().toISOString();
    if (ended.brief === null) this.failures.set(ended.prId, { reason: ended.failure ?? 'internal', at });
    this.log?.info(
      {
        prId: ended.prId,
        outcome: ended.brief === null ? 'failed' : 'brief',
        reason: ended.brief === null ? (ended.failure ?? 'internal') : null,
        gaps: ended.gaps.map((g) => g.kind),
        findings: ended.findings,
        findingsOutdated: ended.findingsOutdated,
        briefRequests: ended.briefRequests,
        intent: ended.intent,
        provider: ended.provider,
        model: ended.model,
        tokensIn: ended.usage?.tokensIn ?? null,
        tokensOut: ended.usage?.tokensOut ?? null,
        costUsd: ended.usage?.costUsd ?? null,
        leftOut: ended.leftOut,
        durationMs: Date.now() - ended.startedAt,
      },
      'pr brief: generated',
    );
  }
}
