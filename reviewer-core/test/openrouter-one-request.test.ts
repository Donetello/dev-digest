import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { OpenRouterProvider, unusableAnswerUsage } from '../src/index.js';

/**
 * AC-34, AC-41, AC-44 — OpenRouterProvider with an injected `fetch` and a
 * deadline. No network: the SDK talks to a fake.
 */

const Answer = z.object({ ok: z.boolean() });
const req = {
  model: 'deepseek/deepseek-v4-flash',
  schema: Answer,
  schemaName: 'Answer',
  messages: [{ role: 'user' as const, content: 'hi' }],
  maxRetries: 0,
};

function completion(content: string, usage?: Record<string, unknown>): Response {
  return new Response(
    JSON.stringify({
      id: 'x',
      object: 'chat.completion',
      created: 1,
      model: req.model,
      choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content } }],
      ...(usage ? { usage } : {}),
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

interface Seen {
  url: string;
  headers: Headers;
  signal: AbortSignal | undefined;
  body: Record<string, unknown>;
}

function fake(handler: (seen: Seen) => Response | Promise<Response>) {
  const seen: Seen[] = [];
  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const s: Seen = {
      url,
      headers: new Headers(init?.headers),
      signal: init?.signal ?? undefined,
      body: typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {},
    };
    seen.push(s);
    return handler(s);
  }) as typeof fetch;
  return { fn, seen };
}

function make(f: typeof fetch, extra: { deadlineMs?: number; disableReasoning?: boolean } = {}) {
  return new OpenRouterProvider('not-a-real-key', {
    fetch: f,
    maxRetries: 0,
    estimateCost: () => null,
    ...extra,
  });
}

describe('OpenRouterProvider with an injected fetch', () => {
  it('sends the key and the usage flag through the injected fetch, once', async () => {
    const f = fake(() =>
      completion('{"ok":true}', { prompt_tokens: 5, completion_tokens: 2, cost: 0.001 }),
    );
    const res = await make(f.fn).completeStructured(req);
    expect(res.data).toEqual({ ok: true });
    expect(res.tokensIn).toBe(5);
    expect(res.costUsd).toBe(0.001);
    expect(f.seen).toHaveLength(1);
    expect(f.seen[0]!.headers.get('authorization')).toBe('Bearer not-a-real-key');
    expect(f.seen[0]!.url).toContain('/chat/completions');
  });

  it('calls the cost billed only when the API reported it for every request', async () => {
    const ask = async (usages: Record<string, unknown>[], answers: string[]) => {
      let i = 0;
      const f = fake(() => completion(answers[i]!, usages[i++]));
      const llm = make(f.fn, {});
      return llm.completeStructured({ ...req, maxRetries: answers.length - 1 });
    };
    const paid = { prompt_tokens: 1, completion_tokens: 1, cost: 0.001 };
    const silent = { prompt_tokens: 1, completion_tokens: 1 };
    expect((await ask([paid], ['{"ok":true}'])).costSource).toBe('billed');
    expect((await ask([silent], ['{"ok":true}'])).costSource).toBe('estimate');
    // The repaired answer was paid for in two requests, one of them without a price.
    expect((await ask([silent, paid], ['{"ok":"yes"}', '{"ok":true}'])).costSource).toBe('estimate');
  });

  it('estimates all calls when one of them came without a price', async () => {
    let i = 0;
    const usages = [{ prompt_tokens: 100, completion_tokens: 1 }, { prompt_tokens: 100, completion_tokens: 1, cost: 0.001 }];
    const f = fake(() => completion(i === 0 ? '{"ok":"yes"}' : '{"ok":true}', usages[i++]));
    const llm = new OpenRouterProvider('not-a-real-key', {
      fetch: f.fn,
      maxRetries: 0,
      estimateCost: (_model, tokensIn) => tokensIn / 1000,
    });
    expect(await llm.completeStructured({ ...req, maxRetries: 1 })).toMatchObject({ costUsd: 0.2, costSource: 'estimate' });
  });

  it('accepts a valid object inside a code fence or prose', async () => {
    const f = fake(() => completion('Here you go:\n```json\n{"ok":true}\n```'));
    const res = await make(f.fn).completeStructured(req);
    expect(res.data).toEqual({ ok: true });
  });

  it('marks an answer without any JSON with the reported usage', async () => {
    const f = fake(() => completion('no json here', { prompt_tokens: 7, completion_tokens: 3 }));
    const err = await make(f.fn)
      .completeStructured(req)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(unusableAnswerUsage(err)).toEqual({ tokensIn: 7, tokensOut: 3, costUsd: null });
    expect(f.seen).toHaveLength(1);
  });

  it('marks a wrong shape with the reported usage', async () => {
    const f = fake(() =>
      completion('{"ok":"yes"}', { prompt_tokens: 4, completion_tokens: 1, cost: 0.5 }),
    );
    const err = await make(f.fn)
      .completeStructured(req)
      .catch((e: unknown) => e);
    expect(unusableAnswerUsage(err)).toEqual({ tokensIn: 4, tokensOut: 1, costUsd: 0.5 });
  });

  it('no choices: marked only when the body has usage (A-7)', async () => {
    const withUsage = fake(
      () =>
        new Response(JSON.stringify({ usage: { prompt_tokens: 9, completion_tokens: 0 } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    );
    const e1 = await make(withUsage.fn)
      .completeStructured(req)
      .catch((e: unknown) => e);
    expect(unusableAnswerUsage(e1)).toEqual({ tokensIn: 9, tokensOut: 0, costUsd: null });

    const without = fake(
      () =>
        new Response(JSON.stringify({ error: { message: 'moderated' } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    );
    const e2 = await make(without.fn)
      .completeStructured(req)
      .catch((e: unknown) => e);
    expect(e2).toBeInstanceOf(Error);
    expect(unusableAnswerUsage(e2)).toBeNull();
  });

  it('a body that never ends: TimeoutError at the deadline, signal aborted', async () => {
    const f = fake(
      (s) =>
        new Response(
          new ReadableStream({
            start(controller) {
              s.signal?.addEventListener('abort', () => controller.error(new Error('aborted')));
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    );
    const err = await make(f.fn, { deadlineMs: 50 })
      .completeStructured(req)
      .catch((e: unknown) => e);
    expect((err as Error).name).toBe('TimeoutError');
    expect(f.seen).toHaveLength(1);
    expect(f.seen[0]!.signal?.aborted).toBe(true);
  });

  it('an ordinary error is not marked and not a TimeoutError', async () => {
    const f = fake(() => new Response('{}', { status: 400 }));
    const err = await make(f.fn, { deadlineMs: 5_000 })
      .completeStructured(req)
      .catch((e: unknown) => e);
    expect((err as Error).name).not.toBe('TimeoutError');
    expect(unusableAnswerUsage(err)).toBeNull();
  });
});

describe('OpenRouterProvider with disableReasoning', () => {
  const refusal = (message: string) =>
    new Response(JSON.stringify({ error: { message, code: 400 } }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });

  it('leaves reasoning to the model by default', async () => {
    const f = fake(() => completion('{"ok":true}'));
    await make(f.fn).completeStructured(req);
    expect(f.seen[0]!.body).not.toHaveProperty('reasoning');
  });

  it('turns reasoning off', async () => {
    const f = fake(() => completion('{"ok":true}'));
    await make(f.fn, { disableReasoning: true }).completeStructured(req);
    expect(f.seen).toHaveLength(1);
    expect(f.seen[0]!.body.reasoning).toEqual({ enabled: false });
  });

  it('asks again without the field when the model cannot work without reasoning', async () => {
    const f = fake((s) =>
      'reasoning' in s.body
        ? refusal('Reasoning is mandatory for this endpoint and cannot be disabled.')
        : completion('{"ok":true}'),
    );
    const res = await make(f.fn, { disableReasoning: true }).completeStructured(req);
    expect(res.data).toEqual({ ok: true });
    expect(f.seen).toHaveLength(2);
    expect(f.seen[1]!.body).not.toHaveProperty('reasoning');
  });

  it('does not repeat a request refused for another reason', async () => {
    const f = fake(() => refusal('Unknown model'));
    await expect(
      make(f.fn, { disableReasoning: true }).completeStructured(req),
    ).rejects.toThrow('Unknown model');
    expect(f.seen).toHaveLength(1);
  });
});
