import OpenAI from 'openai';
import type {
  LLMProvider,
  ModelInfo,
  CompletionRequest,
  CompletionResult,
  StructuredRequest,
  StructuredResult,
} from '@devdigest/shared';
import { llmCall, type LlmCallPolicy, type LlmProviderOptions } from './call.js';
import { toJsonSchema, parseWithRepair, markUnusableAnswer } from '../../platform/structured.js';
import { estimateCost } from './pricing.js';
import { ExternalServiceError } from '../../platform/errors.js';

const DEFAULT_TIMEOUT = 60_000;
const EMBED_MODEL = 'text-embedding-3-small';

/**
 * GPT-5 and the o-series reasoning models reject a custom `temperature` (only
 * the default is allowed) and use `max_completion_tokens` instead of
 * `max_tokens`. Detect them so we can omit/remap those params.
 */
function isReasoningModel(model: string): boolean {
  return /^(gpt-5|o1|o3|o4)/.test(model);
}

/** Build the temperature + token-cap params appropriate for the given model. */
function tuningParams(
  model: string,
  temperature: number | undefined,
  maxTokens: number | undefined,
): Record<string, number> {
  if (isReasoningModel(model)) {
    return maxTokens ? { max_completion_tokens: maxTokens } : {};
  }
  const p: Record<string, number> = { temperature: temperature ?? 0 };
  if (maxTokens) p.max_tokens = maxTokens;
  return p;
}

/**
 * OpenAI LLMProvider.
 * - listModels: dynamic via GET /models (not hardcoded).
 * - completeStructured: response_format json_schema + Zod validate + reprompt.
 * - embed: text-embedding-3-small (1536 dims).
 */
export class OpenAIProvider implements LLMProvider {
  readonly id = 'openai' as const;
  private client: OpenAI;

  private defaultTimeout: number;
  private retry: LlmProviderOptions['retry'];

  constructor(apiKey: string, opts: LlmProviderOptions = {}) {
    // maxRetries: 0 — `llmCall` is the only retry layer (the SDK default of 2
    // multiplied with ours: 12 requests for one failing completion).
    this.client = new OpenAI({
      apiKey,
      maxRetries: 0,
      ...(opts.fetch ? { fetch: opts.fetch } : {}),
    });
    this.defaultTimeout = opts.timeoutMs ?? DEFAULT_TIMEOUT;
    this.retry = opts.retry;
  }

  private policy(timeoutMs?: number): LlmCallPolicy {
    return {
      timeoutMs: timeoutMs ?? this.defaultTimeout,
      retry: this.retry,
      isConnectionError: (err) =>
        err instanceof OpenAI.APIConnectionError &&
        !(err instanceof OpenAI.APIConnectionTimeoutError),
    };
  }

  async listModels(): Promise<ModelInfo[]> {
    return llmCall(this.policy(), async (signal) => {
      const res = await this.client.models.list({ signal });
      return res.data
        .filter((m) => m.id.startsWith('gpt') || m.id.includes('o1') || m.id.includes('o3'))
        .map((m) => ({ id: m.id, provider: 'openai' as const, created: m.created }));
    });
  }

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    return llmCall(this.policy(req.timeoutMs), (signal) => this.doComplete(req, signal));
  }

  private async doComplete(
    req: CompletionRequest,
    signal: AbortSignal | undefined,
  ): Promise<CompletionResult> {
    const res = await this.client.chat.completions.create(
      {
        model: req.model,
        messages: req.messages,
        ...tuningParams(req.model, req.temperature ?? 0.2, req.maxTokens),
      },
      { signal },
    );
    const text = res.choices?.[0]?.message?.content ?? '';
    const tokensIn = res.usage?.prompt_tokens ?? 0;
    const tokensOut = res.usage?.completion_tokens ?? 0;
    return {
      text,
      model: req.model,
      tokensIn,
      tokensOut,
      costUsd: estimateCost(req.model, tokensIn, tokensOut),
    };
  }

  async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const jsonSchema = toJsonSchema(req.schema, req.schemaName);
    const maxRetries = req.maxRetries ?? 2;
    const messages = [...req.messages];
    let tokensIn = 0;
    let tokensOut = 0;
    let lastRaw = '';

    for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
      const res = await llmCall(this.policy(req.timeoutMs), (signal) =>
        this.client.chat.completions.create(
          {
            model: req.model,
            messages,
            ...tuningParams(req.model, req.temperature, req.maxTokens),
            response_format: {
              type: 'json_schema',
              json_schema: { name: req.schemaName, schema: jsonSchema.schema, strict: true },
            },
          },
          { signal },
        ),
      );
      lastRaw = res.choices?.[0]?.message?.content ?? '';
      tokensIn += res.usage?.prompt_tokens ?? 0;
      tokensOut += res.usage?.completion_tokens ?? 0;

      const parsed = parseWithRepair(req.schema, lastRaw);
      if (parsed.ok) {
        return {
          data: parsed.data,
          model: req.model,
          tokensIn,
          tokensOut,
          costUsd: estimateCost(req.model, tokensIn, tokensOut),
          raw: lastRaw,
          attempts: attempt,
        };
      }
      // reprompt-on-error
      messages.push({ role: 'assistant', content: lastRaw });
      messages.push({ role: 'user', content: parsed.repromptMessage });
    }

    throw markUnusableAnswer(
      new ExternalServiceError('OpenAI structured output failed schema validation', {
        raw: lastRaw,
      }),
      { tokensIn, tokensOut, costUsd: estimateCost(req.model, tokensIn, tokensOut) },
    );
  }

  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    return llmCall(this.policy(), async (signal) => {
      const res = await this.client.embeddings.create(
        { model: EMBED_MODEL, input: texts },
        { signal },
      );
      return res.data.map((d) => d.embedding);
    });
  }
}
