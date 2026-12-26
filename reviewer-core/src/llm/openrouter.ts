import OpenAI from 'openai';
import type {
  LLMProvider,
  ModelInfo,
  CompletionRequest,
  CompletionResult,
  StructuredRequest,
  StructuredResult,
} from '@devdigest/shared';
import { toJsonSchema, parseWithRepair, markUnusableAnswer } from './structured.js';

/**
 * The single OpenAI-compatible structured provider, owned by the engine because
 * BOTH consumers need it: the CI runner (the GitHub Action runs reviewer-core
 * directly) and the studio server's openrouter path. Centralizing it here means
 * session grouping, the no-choices guard, request timeouts, and the
 * parse-with-repair loop live in ONE place instead of being duplicated.
 *
 * OpenRouter is OpenAI-compatible, so we drive it with the OpenAI SDK pointed at
 * its baseURL. Only completeStructured is needed by reviewPullRequest; the rest
 * are stubs. Cost attribution is INJECTED (`estimateCost`) so the engine stays
 * free of a pricing table — the server passes its own, the runner passes none.
 */

const NOT_SUPPORTED = 'OpenRouterProvider only implements completeStructured';

export interface OpenRouterProviderOptions {
  /** OpenAI-compatible base URL (default: OpenRouter). */
  baseURL?: string;
  /** Provider id for traces/gating (default 'openrouter'). */
  id?: 'openai' | 'openrouter';
  /** Per-request timeout (ms) — the SDK retries on timeout/5xx/429 with backoff. */
  timeoutMs?: number;
  maxRetries?: number;
  /** Injected cost estimator; returns USD or null when the model is unknown. */
  estimateCost?: (model: string, tokensIn: number, tokensOut: number) => number | null;
  /** Transport override (tests, single-request guard); the SDK default otherwise. */
  fetch?: typeof fetch;
  /**
   * Own deadline for ONE request, headers AND body (ms). The SDK timeout covers
   * only the headers. On expiry the request is aborted and a `TimeoutError` is
   * thrown. Absent: no own deadline.
   */
  deadlineMs?: number;
  /**
   * Ask OpenRouter to turn the model's reasoning off. On a large prompt a model can
   * reason until the deadline and never answer. A model that cannot work without
   * reasoning refuses this with a 400; the request is then sent again without the field.
   */
  disableReasoning?: boolean;
}

/** The model refused `reasoning: { enabled: false }`. */
function isReasoningRefusal(err: unknown): boolean {
  return err instanceof OpenAI.APIError && err.status === 400 && /reasoning/i.test(err.message);
}

function timeoutError(ms: number): Error {
  const err = new Error(`Operation timed out after ${ms}ms`);
  err.name = 'TimeoutError';
  return err;
}

export class OpenRouterProvider implements LLMProvider {
  readonly id: 'openai' | 'openrouter';
  private client: OpenAI;
  private baseURL: string;
  private apiKey: string;
  private estimateCost?: OpenRouterProviderOptions['estimateCost'];
  private fetchImpl?: typeof fetch;
  private deadlineMs?: number;
  private disableReasoning: boolean;

  constructor(apiKey: string, opts: OpenRouterProviderOptions = {}) {
    this.id = opts.id ?? 'openrouter';
    this.apiKey = apiKey;
    this.baseURL = opts.baseURL ?? 'https://openrouter.ai/api/v1';
    this.estimateCost = opts.estimateCost;
    this.fetchImpl = opts.fetch;
    this.deadlineMs = opts.deadlineMs;
    this.disableReasoning = opts.disableReasoning ?? false;
    this.client = new OpenAI({
      apiKey,
      baseURL: this.baseURL,
      timeout: opts.timeoutMs ?? 90_000,
      maxRetries: opts.maxRetries ?? 2,
      ...(opts.fetch ? { fetch: opts.fetch } : {}),
    });
  }

  /** One request under the own deadline (when set); SDK timeout/abort errors become `TimeoutError`. */
  private async withDeadline<T>(fn: (signal: AbortSignal | undefined) => Promise<T>): Promise<T> {
    const ms = this.deadlineMs;
    if (!ms || ms <= 0) return fn(undefined);
    const controller = new AbortController();
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
        reject(timeoutError(ms));
      }, ms);
    });
    const work = fn(controller.signal);
    // After the deadline the aborted request rejects too; nobody awaits it any more.
    work.catch(() => undefined);
    try {
      return await Promise.race([work, timeout]);
    } catch (err) {
      if (timedOut || err instanceof OpenAI.APIConnectionTimeoutError) throw timeoutError(ms);
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const jsonSchema = toJsonSchema(req.schema, req.schemaName);
    const maxRetries = req.maxRetries ?? 2;
    const messages = [...req.messages];
    let tokensIn = 0;
    let tokensOut = 0;
    let costFromApi: number | null = null;
    let everyCostReported = true;
    // With one price missing, the reported sum is only a part: the token prices of all calls come first.
    const cost = () => {
      const estimate = () => this.estimateCost?.(req.model, tokensIn, tokensOut) ?? null;
      return everyCostReported ? costFromApi : (estimate() ?? costFromApi);
    };
    let lastRaw = '';
    let reasoningOff = this.id === 'openrouter' && this.disableReasoning;

    for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
      const send = () => this.withDeadline((signal) =>
        this.client.chat.completions.create(
          {
            model: req.model,
            messages,
            temperature: req.temperature ?? 0,
            ...(req.maxTokens ? { max_tokens: req.maxTokens } : {}),
            response_format: {
              type: 'json_schema',
              json_schema: { name: req.schemaName, schema: jsonSchema.schema, strict: true },
            },
            // OpenRouter session grouping — extra body field (spread is exempt from
            // excess-property checks). Only sent when talking to OpenRouter.
            ...(this.id === 'openrouter' && req.sessionId ? { session_id: req.sessionId } : {}),
            // OpenRouter usage accounting — ask it to return the REAL generation
            // cost (USD) in `usage.cost`, instead of estimating from a price book.
            ...(this.id === 'openrouter' ? { usage: { include: true } } : {}),
            ...(reasoningOff ? { reasoning: { enabled: false } } : {}),
          },
          signal ? { signal } : undefined,
        ),
      );
      const res = await send().catch((err: unknown) => {
        if (!reasoningOff || !isReasoningRefusal(err)) throw err;
        reasoningOff = false;
        return send();
      });

      // OpenRouter can return HTTP 200 with no `choices` (an upstream provider
      // error / moderation / free-tier limit in the body) — surface it. When the
      // body still reports usage, the request was billed: carry it on the error.
      const choice = res.choices?.[0];
      if (!choice) {
        const errMsg = (res as unknown as { error?: { message?: string } }).error?.message;
        const err = new Error(
          `OpenRouter returned no choices for ${req.schemaName}${errMsg ? `: ${errMsg}` : ''}`,
        );
        if (res.usage) {
          const inTok = tokensIn + (res.usage.prompt_tokens ?? 0);
          const outTok = tokensOut + (res.usage.completion_tokens ?? 0);
          const cost = (res.usage as { cost?: number }).cost;
          const total = typeof cost === 'number' ? (costFromApi ?? 0) + cost : costFromApi;
          throw markUnusableAnswer(err, {
            tokensIn: inTok,
            tokensOut: outTok,
            costUsd: total ?? this.estimateCost?.(req.model, inTok, outTok) ?? null,
          });
        }
        throw err;
      }
      lastRaw = choice.message?.content ?? '';
      tokensIn += res.usage?.prompt_tokens ?? 0;
      tokensOut += res.usage?.completion_tokens ?? 0;
      // `usage.cost` is an OpenRouter extension (USD), absent from the OpenAI SDK type.
      const apiCost = (res.usage as { cost?: number } | null | undefined)?.cost;
      if (typeof apiCost === 'number') costFromApi = (costFromApi ?? 0) + apiCost;
      else everyCostReported = false;

      const parsed = parseWithRepair(req.schema, lastRaw);
      if (parsed.ok) {
        return {
          data: parsed.data,
          model: req.model,
          tokensIn,
          tokensOut,
          costUsd: cost(),
          costSource: everyCostReported ? 'billed' : 'estimate',
          raw: lastRaw,
          attempts: attempt,
        };
      }
      messages.push({ role: 'assistant', content: lastRaw });
      messages.push({ role: 'user', content: parsed.repromptMessage });
    }
    throw markUnusableAnswer(
      new Error(`OpenRouter structured output failed schema validation for ${req.schemaName}`),
      {
        tokensIn,
        tokensOut,
        costUsd: cost(),
      },
    );
  }

  /**
   * List models with pricing from the OpenRouter `/models` endpoint (the OpenAI
   * SDK's models.list strips the `pricing` field, so we fetch raw). Prices are
   * converted from per-token to USD per 1M tokens; cheapest output first.
   */
  async listModels(): Promise<ModelInfo[]> {
    const res = await (this.fetchImpl ?? fetch)(`${this.baseURL}/models`, {
      headers: { Authorization: `Bearer ${this.apiKey}` },
    });
    if (!res.ok) throw new Error(`OpenRouter /models returned ${res.status}`);
    const json = (await res.json()) as {
      data?: Array<{
        id: string;
        name?: string;
        context_length?: number;
        pricing?: { prompt?: string; completion?: string };
      }>;
    };
    const models: ModelInfo[] = (json.data ?? []).map((m) => {
      const prompt = Number(m.pricing?.prompt);
      const completion = Number(m.pricing?.completion);
      // OpenRouter uses -1 as a sentinel for variable-priced router pseudo-models
      // (openrouter/auto etc.) — treat negatives as "unknown" so they don't show
      // as $-1000000 and don't sort to the top of the cheapest list.
      const pricing =
        Number.isFinite(prompt) && Number.isFinite(completion) && prompt >= 0 && completion >= 0
          ? { promptPerM: prompt * 1_000_000, completionPerM: completion * 1_000_000 }
          : null;
      return {
        id: m.id,
        provider: 'openrouter' as const,
        label: m.name ?? null,
        pricing,
        contextLength: m.context_length ?? null,
      };
    });
    return models.sort(
      (a, b) => (a.pricing?.completionPerM ?? Infinity) - (b.pricing?.completionPerM ?? Infinity),
    );
  }
  async complete(_req: CompletionRequest): Promise<CompletionResult> {
    throw new Error(NOT_SUPPORTED);
  }
  async embed(_texts: string[]): Promise<number[][]> {
    throw new Error(NOT_SUPPORTED);
  }
}
