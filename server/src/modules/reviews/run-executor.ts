import type { Container } from '../../container.js';
import type { Provider, Review, RunTrace, UnifiedDiff } from '@devdigest/shared';
import {
  reviewPullRequest,
  countBlockers,
  type PromptIntent,
  type PromptLogRecord,
} from '@devdigest/reviewer-core';
import { RunLogger } from '../../platform/run-logger.js';
import { promptLogFields } from '../../platform/prompt-log.js';
import * as schema from '../../db/schema.js';
import type { AgentRow } from '../../db/rows.js';
import type { ReviewRepository, FindingRow, PullRow, ReviewRow } from './repository.js';
import { REVIEW_STRATEGY } from './constants.js';
import { activeSkills, formatSkillBlock, skillLoadSummary, taskLine } from './helpers.js';
import { loadDiff } from './diff-loader.js';
import { IntentService } from './intent-service.js';
import { toPromptIntent } from './domain.js';
import type { OpenedReview } from './ports.js';

/** Thrown by a run when the user cancels it mid-flight (between map files). */
export class RunCancelledError extends Error {
  constructor() {
    super('Run cancelled');
    this.name = 'RunCancelledError';
  }
}

/** Minimal structured logger (pino-compatible: (obj, msg)) for runtime logs. */
export type Logger = {
  info: (obj: unknown, msg?: string) => void;
  warn: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
  debug: (obj: unknown, msg?: string) => void;
};

// A reduced "Review per file" — same schema as Review (the model returns a small
// Review per file; we merge findings + take the worst verdict / mean score).
export type RunOutcome = {
  review: ReviewRow;
  findings: FindingRow[];
  grounding: string;
  raw: Review;
};

const fallbackLine = (reason: string): string =>
  `Using the persisted PR file patches instead of a local git diff (${reason})`;

/**
 * Owns the background execution of queued agent runs (extracted from
 * ReviewService; behaviour unchanged). Loads the diff + intent once, then
 * map-reduces each agent, streaming events over the runBus and persisting each
 * review. Per-agent failures are isolated.
 */
export class ReviewRunExecutor {
  constructor(
    private container: Container,
    private repo: ReviewRepository,
    private agents: Container['agentsRepo'],
  ) {}

  /**
   * Background execution of the queued agent runs (NOT awaited by the route).
   * Loads the diff + intent once, then map-reduces each agent, streaming events
   * over the runBus and persisting each review. Per-agent failures are isolated.
   */
  async executeRuns(
    workspaceId: string,
    pull: PullRow,
    repo: typeof schema.repos.$inferSelect,
    jobs: { agent: AgentRow; runId: string }[],
    logger?: Logger,
  ): Promise<void> {
    // ONE logger fanned out over every queued run: shared pre-work (diff +
    // intent) is streamed into each target agent's Live Log and persisted into
    // each run's trace. Per-agent work below narrows it to a single run.
    const runLog = new RunLogger(
      this.container.runBus,
      jobs.map((j) => j.runId),
      logger,
      { prId: pull.id },
    );

    // Pre-work failure (e.g. diff load) fails EVERY queued run. The error was
    // already emitted via runLog (fanned out → in each run's buffer); here we
    // mark the rows failed and persist the buffered log so it survives a reload.
    const failAll = async (msg: string) => {
      for (const { runId, agent } of jobs) {
        await this.repo
          .completeAgentRun(runId, {
            status: 'failed',
            durationMs: 0,
            tokensIn: 0,
            tokensOut: 0,
            findingsCount: 0,
            grounding: '0/0 passed',
            error: msg,
          })
          .catch((err: unknown) => logger?.warn({ err, runId }, 'could not persist the failed run status'));
        await this.repo
          .saveRunTrace(runId, this.traceFromBuffer(runId, pull, agent, '0/0 passed'))
          .catch((err: unknown) => logger?.warn({ err, runId }, 'could not persist the failed run trace'));
        this.container.runBus.complete(runId);
        this.container.runBus.settle(runId);
      }
    };

    let diff: UnifiedDiff;
    try {
      diff = await this.loadRunDiff(workspaceId, pull, repo, runLog);
    } catch (err) {
      runLog.error((err as Error).message);
      await failAll((err as Error).message);
      return;
    }
    const promptIntent = await this.sharedIntent(workspaceId, pull, diff, jobs.length, runLog, logger);

    for (const { agent, runId } of jobs) {
      try {
        await this.runLogged(workspaceId, pull, repo, diff, agent, runId, runLog, promptIntent, logger);
      } finally {
        // This run's runner has returned; the cancel flag has no reader left.
        this.container.runBus.settle(runId);
      }
    }
  }

  /**
   * A review of one PR by several agents that the caller runs in parallel (`multi-run.ts`).
   * Undefined: the PR or one of the agents is not in the workspace. With stored file patches the
   * diff is loaded in `prepare`; without any it is loaded here and that same diff is used, so a
   * run loads its diff once.
   */
  async openMulti(workspaceId: string, prId: string, agentIds: string[]): Promise<OpenedReview | undefined> {
    const pull = await this.repo.getPull(workspaceId, prId);
    if (!pull) return undefined;
    const repo = await this.repo.getRepo(pull.repoId);
    if (!repo) return undefined;
    const found = await Promise.all(agentIds.map((id) => this.agents.getById(workspaceId, id)));
    const agents = found.filter((agent) => agent !== undefined);
    if (agents.length !== agentIds.length) return undefined;

    let preloaded: UnifiedDiff | undefined;
    let fallback: string | undefined;
    const files = await this.repo.getPrFiles(prId);
    if (!files.some((f) => f.patch)) {
      preloaded = await loadDiff(this.container, this.repo, workspaceId, pull, repo, (reason) => {
        fallback = reason;
      });
    }

    return {
      headSha: pull.headSha,
      hasDiff: !preloaded || preloaded.files.length > 0,
      agents: agents.map(({ id, name, provider, model }) => ({ id, name, provider, model })),
      prepare: async (runIds, logger) => {
        const runLog = new RunLogger(this.container.runBus, runIds, logger, { prId });
        if (fallback) runLog.info(fallbackLine(fallback));
        const diff = preloaded ?? (await this.loadRunDiff(workspaceId, pull, repo, runLog));
        if (diff.files.length === 0) throw new Error('The PR diff is empty — there is nothing to review');
        const intent = await this.sharedIntent(workspaceId, pull, diff, runIds.length, runLog, logger);
        return (index) =>
          this.runLogged(
            workspaceId,
            pull,
            repo,
            diff,
            agents[index]!,
            runIds[index]!,
            runLog,
            intent,
            logger,
            true,
          );
      },
      closedTrace: (index, runId, durationMs) =>
        this.traceFromBuffer(runId, pull, agents[index]!, '0/0 passed', durationMs),
    };
  }

  /** The diff of the run; rejects with the reason the run is stored with. */
  private async loadRunDiff(
    workspaceId: string,
    pull: PullRow,
    repo: typeof schema.repos.$inferSelect,
    runLog: RunLogger,
  ): Promise<UnifiedDiff> {
    try {
      return await runLog.step(
        'Loading PR diff',
        () =>
          loadDiff(this.container, this.repo, workspaceId, pull, repo, (reason) =>
            runLog.info(fallbackLine(reason)),
          ),
        { kind: 'tool' },
      );
    } catch (err) {
      throw new Error(`Failed to load PR diff: ${(err as Error).message}`);
    }
  }

  /**
   * Intent of the PR: ONE step shared by every agent of the batch. It never
   * throws and is deliberately not wrapped in `runLog.step` (that emits an
   * `error` event, which the client turns into a toast, on a failure that does
   * not fail the review): without an intent the agents just run as before.
   */
  private async sharedIntent(
    workspaceId: string,
    pull: PullRow,
    diff: UnifiedDiff,
    agentCount: number,
    runLog: RunLogger,
    logger?: Logger,
  ): Promise<PromptIntent | undefined> {
    runLog.info(`Diff ready — ${diff.files.length} changed file(s); starting ${agentCount} agent run(s)`);
    const storedIntent = await new IntentService(this.container, logger).deriveForReview(
      workspaceId,
      pull.id,
      runLog,
    );
    return storedIntent ? toPromptIntent(storedIntent) : undefined;
  }

  /**
   * One agent with its log lines around it; never rejects. `strict` is the rule of a multi-agent
   * run: a run that has left `running` is not written again.
   */
  private async runLogged(
    workspaceId: string,
    pull: PullRow,
    repo: typeof schema.repos.$inferSelect,
    diff: UnifiedDiff,
    agent: AgentRow,
    runId: string,
    runLog: RunLogger,
    promptIntent?: PromptIntent,
    logger?: Logger,
    strict = false,
  ): Promise<void> {
    const agentStart = Date.now();
    logger?.info(
      { runId, agent: agent.name, provider: agent.provider, model: agent.model, prId: pull.id },
      `review: agent "${agent.name}" started (${agent.provider}/${agent.model})`,
    );
    try {
      const outcome = await this.runOneAgent(
        workspaceId,
        pull,
        repo,
        diff,
        agent,
        runId,
        runLog,
        promptIntent,
        logger,
        strict,
      );
      logger?.info(
        {
          runId,
          agent: agent.name,
          findings: outcome.findings.length,
          grounding: outcome.grounding,
          durationMs: Date.now() - agentStart,
        },
        `review: agent "${agent.name}" done — ${outcome.findings.length} finding(s)`,
      );
    } catch (err) {
      // runOneAgent already persisted the failure/cancel (status + error +
      // trace) and completed the bus; here we only log at the run level.
      const cancelled = err instanceof RunCancelledError;
      logger?.[cancelled ? 'info' : 'error'](
        { runId, agent: agent.name, err: (err as Error).message, durationMs: Date.now() - agentStart },
        `review: agent "${agent.name}" ${cancelled ? 'cancelled' : 'failed'}`,
      );
    }
  }

  /**
   * Resolve the agent's skills into prompt blocks and log what was loaded
   * (names, what was skipped and why, approximate tokens added).
   */
  private async loadSkillBlocks(
    agentId: string,
    runLog: RunLogger,
  ): Promise<{ blocks: string[]; skillIds: string[] }> {
    const links = await this.agents.linkedSkills(agentId);
    const active = activeSkills(links);
    const blocks = active.map((l) => formatSkillBlock(l.skill));
    const tokens = blocks.length ? this.container.tokenizer.count(blocks.join('\n\n')) : 0;
    const { message, skipped } = skillLoadSummary(links, tokens);
    if (links.length === 0) runLog.info(message);
    else runLog.info(message, { skills: active.map((l) => l.skill.name), skipped, tokens });
    return { blocks, skillIds: active.map((l) => l.skill.id) };
  }

  /**
   * The project-context documents of this run (the agent's, then those of its active skills),
   * read from the clone's last sync. One Live log line; paths, tokens and reasons only - never text.
   */
  private async loadProjectDocuments(
    workspaceId: string,
    pull: PullRow,
    agentId: string,
    skillIds: string[],
    runLog: RunLogger,
  ) {
    const docs = await this.container.projectContext.forRun({
      workspaceId,
      repoId: pull.repoId,
      agentId,
      skillIds,
    });
    runLog.info(docs.summary, {
      included: docs.documents.map((d) => ({ path: d.path, tokens: d.tokens })),
      skipped: docs.skipped,
    });
    return docs;
  }

  /** Execute a single agent's review against a PR, streaming progress. */
  private async runOneAgent(
    workspaceId: string,
    pull: PullRow,
    repo: typeof schema.repos.$inferSelect,
    diff: UnifiedDiff,
    agent: AgentRow,
    runId: string,
    parentLog: RunLogger,
    promptIntent?: PromptIntent,
    logger?: Logger,
    strict = false,
  ): Promise<RunOutcome> {
    const start = Date.now();
    // Narrow the fanned-out pre-work logger to THIS run; the shared diff/intent
    // events are already in this run's buffer, so the persisted trace below
    // (built from the buffer) includes them too.
    const runLog = parentLog.forRun(runId, { agent: agent.name });

    runLog.info(`Starting review with agent "${agent.name}" (${agent.provider}/${agent.model})`);

    try {
      // Resolve the agent's LLM provider. (container.llm throws if the provider
      // key is missing — caught below and persisted as a failed run.)
      const llm = await runLog.step(
        `Resolving ${agent.provider} provider`,
        () => this.container.llm(agent.provider as Provider),
        { kind: 'tool' },
      );

      // Per-agent repo-intel toggle (Agent editor). When an agent opts out we
      // skip all enrichment entirely so its prompt is identical to the
      // repo-intel-off baseline — independent of the global REPO_INTEL_ENABLED
      // flag, which still gates the facade internally.
      const repoIntelOn = agent.repoIntel !== false;
      if (!repoIntelOn) runLog.info('Repo intel disabled for this agent — skipping context enrichment');

      // T1.3 — callers-in-prompt. Best-effort: when repo-intel is off the facade
      // returns []; we omit the section and behavior is identical to the
      // pre-T1.3 prompt (acceptance #10).
      const callersDigest = repoIntelOn
        ? await this.buildCallersDigest(pull.repoId, diff, runLog)
        : undefined;

      // T3 — repo skeleton + "changed files are top-5%" framing. Both best-
      // effort: when repo-intel is off / unindexed the facade degrades and the
      // prompt is identical to the pre-T3 shape.
      const repoMap = repoIntelOn ? await this.buildRepoMapDigest(pull.repoId, runLog) : undefined;
      const rankNote = repoIntelOn ? await this.buildRankNote(pull.repoId, diff, runLog) : '';

      const task = taskLine(pull) + rankNote;

      // Skills: enabled links of this agent, in link order, one block each.
      const { blocks: skillBlocks, skillIds } = await this.loadSkillBlocks(agent.id, runLog);
      // Project context: documents attached to the agent and to its active skills, full text.
      const projectDocs = await this.loadProjectDocuments(workspaceId, pull, agent.id, skillIds, runLog);

      // ---- Engine: assemble → single-pass → grounding -----------------------
      // The pure review pipeline lives in @devdigest/reviewer-core (shared with
      // the CI runner). The service owns only I/O: repo-intel context resolution
      // above, and persistence + observability below.
      const promptLogVerbose = this.container.config.promptLog.verbose;
      const outcome = await reviewPullRequest({
        systemPrompt: agent.systemPrompt,
        model: agent.model,
        diff,
        llm,
        // Per-agent review strategy (configured in the Agent editor); falls back
        // to the studio default. single-pass = whole diff in one call.
        strategy: agent.strategy ?? REVIEW_STRATEGY,
        // T1.3 — pass the callers digest only when we built one. assemblePrompt
        // omits the section when this is empty/undefined.
        ...(callersDigest ? { callers: callersDigest } : {}),
        // T3 — repo skeleton, same omit-when-empty contract.
        ...(repoMap ? { repoMap } : {}),
        // Linked skills (trusted-ish, curated in the Skills page). Omitted when none.
        ...(skillBlocks.length > 0 ? { skills: skillBlocks } : {}),
        // Project documents (path + full text, untrusted). Omitted when none was included,
        // so the prompt is then the one of a run without the feature.
        ...(projectDocs.documents.length > 0
          ? { specs: projectDocs.documents.map((d) => ({ path: d.path, text: d.text })) }
          : {}),
        // PR author's description/body — untrusted; assemblePrompt wraps +
        // truncates it. Omitted when the PR has no body.
        ...(pull.body ? { prDescription: pull.body } : {}),
        // The PR's derived intent (shared by every agent of the batch). Omitted
        // when the step produced none, so the prompt is then unchanged.
        ...(promptIntent ? { intent: promptIntent } : {}),
        task,
        sessionId: `${repo.owner}/${repo.name}#${pull.number}:${agent.name}`,
        onEvent: (e) => runLog.event(e.kind, e.msg, e.data),
        // Prompt-assembly log: section names / sources / sizes per LLM call,
        // correlated by run id. Metadata only (platform/prompt-log.ts); the
        // exact tokenizer runs only in the local verbose mode.
        correlationId: runId,
        ...(promptLogVerbose ? { countTokens: (t: string) => this.container.tokenizer.count(t) } : {}),
        ...(logger
          ? {
              onPromptAssembled: (rec: PromptLogRecord) =>
                logger.info(
                  promptLogFields(rec, {
                    verbose: promptLogVerbose,
                    agent: agent.name,
                    provider: agent.provider,
                  }),
                  'review: prompt assembled',
                ),
            }
          : {}),
        checkCancelled: () => {
          if (this.container.runBus.isCancelled(runId)) throw new RunCancelledError();
        },
      });
      // The engine only checks for cancellation BEFORE each LLM call. A cancel
      // that lands while the (last) call is in flight must still win: persist
      // nothing and take the cancelled path below.
      if (this.container.runBus.isCancelled(runId)) throw new RunCancelledError();
      const { tokensIn, tokensOut, costUsd, grounding } = outcome;

      const keptFindings = outcome.review.findings;

      const durationMs = Date.now() - start;

      // Deterministic blocker count (severity ≥ the agent's gate) — the signal
      // the timeline colors on, NOT the model's self-reported verdict.
      const blockers = countBlockers(keptFindings, agent.ciFailOn);

      // ---- Persist review + findings + run status: ONE transaction ----------
      // The run row is moved to 'done' inside the same transaction and only if
      // it is still 'running'. If the user cancelled meanwhile, that update
      // matches nothing → we throw → the review and findings roll back, so a
      // cancelled run can never leave a review behind (and vice versa).
      const { review, findingRows } = await this.repo.transaction(async (tx) => {
        const review = await tx.insertReview({
          workspaceId,
          prId: pull.id,
          agentId: agent.id,
          runId,
          kind: 'review',
          verdict: outcome.review.verdict,
          summary: outcome.review.summary,
          score: outcome.review.score,
          model: agent.model,
        });
        const findingRows = await tx.insertFindings(review.id, keptFindings);
        // Mark the commit this review ran against so the PR list can tell
        // reviewed / needs-review (head moved) / stale apart.
        await tx.markReviewed(pull.id, pull.headSha);
        const completed = await tx.completeAgentRun(
          runId,
          {
            status: 'done',
            durationMs,
            tokensIn,
            tokensOut,
            costUsd,
            findingsCount: findingRows.length,
            grounding,
            score: outcome.review.score,
            blockers,
            error: null,
          },
          { onlyRunning: strict },
        );
        if (!completed) throw new RunCancelledError();
        return { review, findingRows };
      });
      runLog.result(`Persisted review ${review.id} with ${findingRows.length} finding(s)`);

      const trace: RunTrace = {
        config: {
          agent: agent.name,
          version: String(agent.version),
          provider: agent.provider,
          model: agent.model,
          pr: pull.number,
          source: 'local',
        },
        stats: {
          duration_ms: durationMs,
          tokens_in: tokensIn,
          tokens_out: tokensOut,
          cost_usd: costUsd,
          findings: findingRows.length,
          grounding,
        },
        prompt_assembly: outcome.assembly,
        tool_calls: outcome.chunks.map((c) => ({
          tool: 'review_file',
          args: c.label,
          meta: outcome.mode,
          ms: Math.round(durationMs / Math.max(outcome.chunks.length, 1)),
        })),
        raw_output: outcome.raw,
        memory_pulled: [],
        specs_read: projectDocs.documents.map((d) => d.path),
        project_context: projectDocs.documents.map((d) => ({ path: d.path, tokens: d.tokens })),
        // Persisted log = the run's FULL event buffer (incl. shared pre-work:
        // diff load + intent), not just events recorded inside this method.
        log: runLog.logFor(runId),
      };
      runLog.info('Run complete; trace persisted');
      await this.repo.saveRunTrace(runId, trace);
      this.container.runBus.complete(runId);

      return { review, findings: findingRows, grounding, raw: outcome.review };
    } catch (err) {
      // Failure/cancel: persist status + the error text + the log-so-far so the
      // run (and WHY it failed) is visible on the UI after a reload.
      const cancelled = err instanceof RunCancelledError;
      // A multi-agent run that was closed (Stop, deadline) has its end stored already.
      if (strict && (cancelled || this.container.runBus.isCancelled(runId))) {
        this.container.runBus.complete(runId);
        throw new RunCancelledError();
      }
      const status = cancelled ? 'cancelled' : 'failed';
      const msg = cancelled ? 'Cancelled by user' : (err as Error).message;
      runLog.error(cancelled ? 'Run cancelled by user' : `Run failed: ${msg}`);
      const stored = await this.repo
        .completeAgentRun(
          runId,
          {
            status,
            durationMs: Date.now() - start,
            tokensIn: 0,
            tokensOut: 0,
            findingsCount: 0,
            grounding: '0/0 passed',
            error: msg,
          },
          { onlyRunning: strict },
        )
        .catch((e: unknown) => {
          runLog.error(`Could not persist the run status: ${(e as Error).message}`);
          return false;
        });
      if (!strict || stored) {
        await this.repo
          .saveRunTrace(runId, this.traceFromBuffer(runId, pull, agent, '0/0 passed', Date.now() - start))
          .catch((e: unknown) => runLog.error(`Could not persist the run trace: ${(e as Error).message}`));
      }
      this.container.runBus.complete(runId);
      throw err;
    }
  }

  /**
   * Build a compact "Callers of changed symbols" digest for the prompt.
   *
   * Returns `undefined` when nothing should be added (flag off, no callers
   * found, or repo-intel errors) — `reviewPullRequest` omits the section in
   * that case (acceptance #10: flag off → identical prompt).
   *
   * Compact format: one bullet per caller, grouped by file. Trimmed (limit 10
   * rows per `getCallerSignatures` call) so the section stays under ~600
   * tokens even on heavy PRs.
   */
  private async buildCallersDigest(
    repoId: string,
    diff: UnifiedDiff,
    runLog: RunLogger,
  ): Promise<string | undefined> {
    const changedFiles = diff.files.map((f) => f.path);
    if (changedFiles.length === 0) return undefined;
    let rows;
    try {
      rows = await this.container.repoIntel.getCallerSignatures(repoId, changedFiles, 10);
    } catch (err) {
      // Never let an enrichment break the run — surface only as a Live Log info.
      runLog.info(`callers digest: repoIntel failed — ${(err as Error).message}`);
      return undefined;
    }
    if (rows.length === 0) return undefined;

    const byFile = new Map<string, string[]>();
    for (const r of rows) {
      const lines = byFile.get(r.file) ?? [];
      lines.push(`- \`${r.symbol}\` — ${r.signature}`);
      byFile.set(r.file, lines);
    }
    const out: string[] = [];
    for (const [file, lines] of byFile) {
      out.push(`### ${file}`);
      out.push(...lines);
    }
    runLog.info(`callers digest: ${rows.length} caller signature(s) attached`);
    return out.join('\n');
  }

  /**
   * T3 — fetch the cached repo skeleton for the prompt's `## Repo skeleton`
   * slot. Returns `undefined` when repo-intel is off / the repo isn't indexed
   * (the facade degrades), so the prompt stays identical to the pre-T3 shape.
   */
  private async buildRepoMapDigest(
    repoId: string,
    runLog: RunLogger,
  ): Promise<string | undefined> {
    try {
      const map = await this.container.repoIntel.getRepoMap(repoId);
      if (map.degraded || map.text.trim().length === 0) return undefined;
      runLog.info(`repo map: ${map.tokens} token(s) attached (cached=${map.cached})`);
      return map.text;
    } catch (err) {
      runLog.info(`repo map: repoIntel failed — ${(err as Error).message}`);
      return undefined;
    }
  }

  /**
   * T3 — a one-line "N of M changed files are in the top 5% most-depended-on"
   * note appended to the task framing, so the model prioritises hot core files.
   * Empty string when repo-intel is off / no changed file is hot.
   */
  private async buildRankNote(
    repoId: string,
    diff: UnifiedDiff,
    runLog: RunLogger,
  ): Promise<string> {
    const changedFiles = diff.files.map((f) => f.path);
    if (changedFiles.length === 0) return '';
    try {
      const ranks = await this.container.repoIntel.getFileRank(repoId, changedFiles);
      if (ranks.length === 0) return '';
      const hot = ranks.filter((r) => r.percentile >= 95);
      if (hot.length === 0) return '';
      runLog.info(`file rank: ${hot.length}/${changedFiles.length} changed file(s) in top 5%`);
      return `\n\n${hot.length} of ${changedFiles.length} changed file(s) are in the top 5% most-depended-on (high blast risk) — prioritise their correctness.`;
    } catch {
      return '';
    }
  }

  /**
   * A minimal RunTrace whose `log` is the run's full SSE buffer — persisted on
   * failure/cancel (and pre-work failures) so the events (and WHY it failed)
   * survive a reload, not just the in-memory stream.
   */
  private traceFromBuffer(
    runId: string,
    pull: PullRow,
    agent: AgentRow,
    grounding: string,
    durationMs = 0,
  ): RunTrace {
    return {
      config: {
        agent: agent.name,
        version: String(agent.version),
        provider: agent.provider,
        model: agent.model,
        pr: pull.number,
        source: 'local',
      },
      stats: { duration_ms: durationMs, tokens_in: 0, tokens_out: 0, cost_usd: null, findings: 0, grounding },
      prompt_assembly: { system: agent.systemPrompt, skills: null, memory: null, specs: null, user: '' },
      tool_calls: [],
      raw_output: '',
      memory_pulled: [],
      specs_read: [],
      log: this.container.runBus.buffer(runId).map((e) => ({ t: e.t, kind: e.kind, msg: e.msg })),
    };
  }
}
