import { createHash } from 'node:crypto';
import { FEATURE_MODELS, type IntentSource, type LLMProvider } from '@devdigest/shared';
import {
  INTENT_LIMITS,
  INTENT_PROMPT_VERSION,
  canonicalIntentInput,
  clampIntentInput,
  confidenceFromSources,
  deriveIntent,
  extractClosingIssueRefs,
  extractDocLinks,
  type DerivedIntent,
  type DocLink,
  type IntentInput,
} from '@devdigest/reviewer-core';
import { AppError, ConfigError, NotFoundError } from '../../platform/errors.js';
import { readContainedFile } from '../../platform/contained-read.js';
import {
  MAX_DOC_BYTES,
  contentFromAddedPatch,
  isStale,
  type IntentFailure,
  type NewStoredIntent,
  type PullForIntent,
  type StoredIntent,
} from './domain.js';
import type { IntentDeps, IntentEvents, Log } from './ports.js';

/**
 * Why a step failed, safe to log: a code, the class name of the error and an HTTP
 * status. It never carries the error's own message: a structured-output error can
 * quote the very text the model was given (the PR description, a ticket, a plan).
 */
class IntentStepError extends Error {
  constructor(
    readonly code: IntentFailure,
    readonly errorName: string,
    readonly status?: number,
    /** Set only for errors whose message is known to be free of source text. */
    readonly safeMessage?: string,
  ) {
    super(code);
    this.name = 'IntentStepError';
  }
}

function describeCause(err: unknown): { errorName: string; status?: number } {
  const errorName = err instanceof Error ? err.name : typeof err;
  const status = (err as { status?: unknown } | null)?.status;
  return { errorName, ...(typeof status === 'number' ? { status } : {}) };
}

/** What `compute` hands back. */
interface Computed {
  intent: StoredIntent;
  headSha: string;
  cached: boolean;
  persisted: boolean;
}

const sameRepo = (a: { owner: string; name: string }, b: { owner: string; name: string }) =>
  a.owner.toLowerCase() === b.owner.toLowerCase() && a.name.toLowerCase() === b.name.toLowerCase();

/**
 * The intent step of a review: gathers what the PR says about its purpose
 * (description, ticket, plan/spec documents of the same repository, commits,
 * branch, file paths), asks a cheap model for the intent once per PR, caches the
 * result by a hash of the input and stores it. Everything it reads is author
 * text, so none of it is ever logged: only kinds, references, sizes and codes.
 */
export class IntentService {
  constructor(
    private readonly deps: IntentDeps,
    private readonly log?: Log,
  ) {}

  /**
   * The review path. Never throws: `undefined` means the review runs without the
   * intent section, and the reason is reported through `events` as a code.
   */
  async deriveForReview(workspaceId: string, prId: string, events: IntentEvents): Promise<StoredIntent | undefined> {
    try {
      const done = await this.compute(workspaceId, prId, false, events);
      return done.intent;
    } catch (err) {
      const step =
        err instanceof IntentStepError ? err : new IntentStepError('unexpected', describeCause(err).errorName);
      const data = {
        code: step.code,
        errorName: step.errorName,
        ...(step.status !== undefined ? { status: step.status } : {}),
        ...(step.safeMessage ? { message: step.safeMessage } : {}),
      };
      events.info(`PR intent unavailable (${step.code}) — reviewing without it`, data);
      this.log?.warn({ prId, ...data }, 'intent: unavailable, reviewing without it');
      return undefined;
    }
  }

  /** The stored intent of a PR and whether the PR head moved since. Never computes anything. */
  async get(workspaceId: string, prId: string): Promise<{ intent: StoredIntent; stale: boolean } | null> {
    const pull = await this.deps.intents.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    const stored = await this.deps.intents.get(prId);
    return stored ? { intent: stored, stale: isStale(stored, pull.headSha) } : null;
  }

  /** Forced recompute (bypasses the cache). Throws an `AppError` on failure. */
  async recompute(workspaceId: string, prId: string): Promise<{ intent: StoredIntent; stale: boolean }> {
    const noop: IntentEvents = { info: () => undefined, tool: () => undefined, result: () => undefined };
    try {
      const done = await this.compute(workspaceId, prId, true, noop);
      if (!done.persisted) throw new IntentStepError('persist_failed', 'PersistError');
      return { intent: done.intent, stale: isStale(done.intent, done.headSha) };
    } catch (err) {
      if (err instanceof NotFoundError) throw err;
      const step =
        err instanceof IntentStepError ? err : new IntentStepError('unexpected', describeCause(err).errorName);
      this.log?.warn(
        { prId, code: step.code, errorName: step.errorName, ...(step.status !== undefined ? { status: step.status } : {}) },
        'intent: recompute failed',
      );
      if (step.code === 'no_model_key') {
        throw new AppError(
          'intent_model_not_configured',
          'The model for PR intent has no API key configured. Add the key in Settings.',
          409,
        );
      }
      throw new AppError('intent_failed', 'Could not derive the PR intent. Try again later.', 502);
    }
  }

  // ---- the shared path -------------------------------------------------------

  private async compute(
    workspaceId: string,
    prId: string,
    force: boolean,
    events: IntentEvents,
  ): Promise<Computed> {
    const started = Date.now();
    const pull = await this.deps.intents.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');

    const choice = await this.deps.featureModels.featureModelOverride(workspaceId, 'review_intent');
    const registry = FEATURE_MODELS.find((f) => f.id === 'review_intent');
    if (!choice && !registry) throw new IntentStepError('unexpected', 'MissingFeatureModel');
    const provider = choice?.provider ?? registry!.defaultProvider;
    const model = choice?.model ?? registry!.defaultModel;
    events.info(`PR intent: deriving with ${provider}/${model}`);

    const { input, sources } = await this.gather(pull, events);

    const codeConfidence = confidenceFromSources({
      issueRead: input.issue !== null,
      docsRead: clampIntentInput(input).docs.length,
      description: input.description,
    });
    const inputHash = createHash('sha256')
      .update([String(INTENT_PROMPT_VERSION), provider, model, pull.headSha, canonicalIntentInput(input)].join('\n'))
      .digest('hex');

    const stored = await this.deps.intents.get(prId);
    if (!force && stored && stored.inputHash === inputHash) {
      events.result(`PR intent ready — confidence ${stored.confidence} (from cache)`, {
        confidence: stored.confidence,
        cached: true,
      });
      this.logDerived(prId, stored, true, Date.now() - started);
      return { intent: stored, headSha: pull.headSha, cached: true, persisted: true };
    }

    let llm: LLMProvider;
    try {
      llm = await this.deps.llm(provider);
    } catch (err) {
      if (err instanceof ConfigError) {
        // The message names the missing key only ("OPENROUTER_API_KEY is not configured").
        throw new IntentStepError('no_model_key', err.name, undefined, err.message);
      }
      throw new IntentStepError('unexpected', describeCause(err).errorName);
    }

    events.tool(`PR intent: calling ${provider}/${model}`);
    let derived: DerivedIntent;
    try {
      derived = await deriveIntent({
        llm,
        model,
        input,
        codeConfidence,
        sessionId: `${pull.repo.owner}/${pull.repo.name}#${pull.number}:intent`,
      });
    } catch (err) {
      const cause = describeCause(err);
      throw new IntentStepError('model_error', cause.errorName, cause.status);
    }

    const value: NewStoredIntent = {
      intent: derived.intent,
      inScope: derived.in_scope,
      outOfScope: derived.out_of_scope,
      confidence: derived.confidence,
      sources,
      provider,
      model,
      headSha: pull.headSha,
      inputHash,
      tokensIn: derived.tokensIn,
      tokensOut: derived.tokensOut,
      costUsd: derived.costUsd,
    };

    let intent: StoredIntent;
    let persisted = true;
    try {
      intent = await this.deps.intents.upsert(prId, value);
    } catch (err) {
      // The review can still use the intent; only the cache is lost.
      persisted = false;
      intent = { ...value, prId, updatedAt: new Date() };
      const cause = describeCause(err);
      events.info('PR intent could not be saved (persist_failed) — used for this review only', {
        code: 'persist_failed',
        errorName: cause.errorName,
      });
      this.log?.warn({ prId, code: 'persist_failed', errorName: cause.errorName }, 'intent: could not save');
    }

    events.result(`PR intent ready — confidence ${intent.confidence} (model ${provider}/${model})`, {
      confidence: intent.confidence,
      cached: false,
      tokensIn: intent.tokensIn,
      tokensOut: intent.tokensOut,
      costUsd: intent.costUsd,
    });
    this.logDerived(prId, intent, false, Date.now() - started);
    return { intent, headSha: pull.headSha, cached: false, persisted };
  }

  /** One structured server-log line: counts and identifiers, never text. */
  private logDerived(prId: string, intent: StoredIntent, cached: boolean, durationMs: number): void {
    const bySource: Record<string, number> = {};
    for (const s of intent.sources) bySource[s.status] = (bySource[s.status] ?? 0) + 1;
    this.log?.info(
      {
        prId,
        provider: intent.provider,
        model: intent.model,
        tokensIn: intent.tokensIn,
        tokensOut: intent.tokensOut,
        costUsd: intent.costUsd,
        durationMs,
        confidence: intent.confidence,
        cached,
        sources: bySource,
      },
      cached ? 'intent: served from cache' : 'intent: derived',
    );
  }

  // ---- gathering the sources ---------------------------------------------------

  private async gather(
    pull: PullForIntent,
    events: IntentEvents,
  ): Promise<{ input: IntentInput; sources: IntentSource[] }> {
    const repo = { owner: pull.repo.owner, name: pull.repo.name };
    const body = pull.body ?? '';
    const sources: IntentSource[] = [];
    const record = (s: IntentSource) => {
      sources.push(s);
      const label = s.ref ? `${s.kind} ${s.ref}` : s.kind;
      const state =
        s.status === 'read'
          ? `read (${s.chars} chars)`
          : s.status === 'not_found'
            ? 'not found'
            : 'mentioned, not read';
      events.info(`PR intent source: ${label} — ${state}`, { kind: s.kind, ref: s.ref, status: s.status, chars: s.chars });
    };

    if (body.trim().length > 0) record({ kind: 'description', ref: '', status: 'read', chars: body.length });

    // The ticket: what GitHub links, else a closing keyword in the text. A bare #N is no ticket.
    const issueNumber = await this.findTicket(pull, repo);
    let issue: IntentInput['issue'] = null;
    if (issueNumber !== undefined) {
      try {
        const gh = await this.deps.github();
        const meta = await gh.getIssue(repo, issueNumber);
        issue = { number: meta.number, title: meta.title, body: meta.body ?? null };
        record({ kind: 'issue', ref: `#${issueNumber}`, status: 'read', chars: (meta.body ?? '').length });
      } catch {
        record({ kind: 'issue', ref: `#${issueNumber}`, status: 'not_found', chars: 0 });
      }
    }

    // Plan/spec documents named in the description or in the ticket.
    const links = mergeDocLinks(extractDocLinks(body, repo), issue ? extractDocLinks(issue.body ?? '', repo) : []);
    const files = await this.deps.intents.listFiles(pull.id);
    const docs: IntentInput['docs'] = [];
    let attempted = 0;
    for (const link of links) {
      if (link.kind === 'external') {
        record({ kind: 'doc', ref: link.ref, status: 'skipped_external', chars: 0 });
        continue;
      }
      if (attempted >= INTENT_LIMITS.maxDocs) continue;
      attempted += 1;
      const content = await this.readDocument(pull, link.path, files);
      if (content === null) {
        record({ kind: 'doc', ref: link.path, status: 'not_found', chars: 0 });
      } else {
        docs.push({ path: link.path, content });
        record({ kind: 'doc', ref: link.path, status: 'read', chars: content.length });
      }
    }

    // Indirect evidence: always available.
    const commits = await this.deps.intents.listCommitMessages(pull.id, INTENT_LIMITS.maxCommits);
    record({ kind: 'commits', ref: '', status: 'read', chars: commits.reduce((n, m) => n + m.length, 0) });
    record({ kind: 'branch', ref: '', status: 'read', chars: pull.branch.length });
    record({
      kind: 'files',
      ref: '',
      status: 'read',
      chars: files.reduce((n, f) => n + f.path.length, 0),
    });

    return {
      input: {
        repo,
        title: pull.title,
        description: pull.body,
        branch: pull.branch,
        issue,
        docs,
        commits,
        files: files.map((f) => ({ path: f.path, additions: f.additions, deletions: f.deletions })),
      },
      sources,
    };
  }

  private async findTicket(pull: PullForIntent, repo: { owner: string; name: string }): Promise<number | undefined> {
    try {
      const reader = await this.deps.closingIssues();
      const refs = await reader.closingIssueRefs(repo, pull.number);
      const own = refs.find((r) => sameRepo(r, repo));
      if (own) return own.number;
    } catch {
      // GitHub unavailable or no token: fall back to the text below.
    }
    return extractClosingIssueRefs(`${pull.title}\n${pull.body ?? ''}`, repo)[0];
  }

  /** The head commit first, then the clone's working tree, then the patch of a file this PR adds. */
  private async readDocument(
    pull: PullForIntent,
    path: string,
    files: { path: string; patch: string | null }[],
  ): Promise<string | null> {
    try {
      const atHead = await this.deps.gitRefReader.readFileAtRef(pull.repo, pull.headSha, path, {
        maxBytes: MAX_DOC_BYTES,
      });
      if (atHead !== null) return atHead;
    } catch {
      // treated as "not there"; try the next place
    }
    if (pull.repo.clonePath) {
      const inTree = await readContainedFile(pull.repo.clonePath, path, { maxBytes: MAX_DOC_BYTES });
      if (inTree !== null) return inTree;
    }
    const added = files.find((f) => f.path === path);
    return added ? contentFromAddedPatch(added.patch) : null;
  }
}

/** Concatenates link lists keeping the first occurrence, and the external-link cap across both. */
function mergeDocLinks(a: DocLink[], b: DocLink[]): DocLink[] {
  const seen = new Set<string>();
  const out: DocLink[] = [];
  let external = 0;
  for (const link of [...a, ...b]) {
    const key = link.kind === 'repo' ? `repo:${link.path}` : `ext:${link.ref}`;
    if (seen.has(key)) continue;
    if (link.kind === 'external') {
      if (external >= INTENT_LIMITS.maxExternal) continue;
      external += 1;
    }
    seen.add(key);
    out.push(link);
  }
  return out;
}
