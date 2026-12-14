import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { Container } from '../src/container.js';
import { loadConfig } from '../src/platform/config.js';
import { ConfigError } from '../src/platform/errors.js';
import { singleDispatch } from '../src/adapters/llm/single-dispatch.js';
import { unusableAnswerUsage } from '@devdigest/reviewer-core';
import type { Db } from '../src/db/client.js';
import type { SecretsProvider } from '@devdigest/shared';

/**
 * AC-34, AC-41, AC-44 — `llmOnce` sends at most one request, whatever the
 * provider answers: no retry layer, no redirect, no second call, no `/models`.
 */

const Answer = z.object({ ok: z.boolean() });
type Id = 'openai' | 'anthropic' | 'openrouter';

const MODELS: Record<Id, string> = {
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-haiku-latest',
  openrouter: 'deepseek/deepseek-v4-flash',
};

interface Seen {
  url: string;
}

function fake(handler: () => Response | Promise<Response>) {
  const seen: Seen[] = [];
  const fn = (async (input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    seen.push({ url });
    return handler();
  }) as typeof fetch;
  return { fn, seen };
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

/** An answer in the shape the provider speaks; `text` null = no text at all. */
function answer(id: Id, text: string | null, input?: unknown): Response {
  if (id === 'anthropic') {
    return json({
      id: 'm1',
      type: 'message',
      role: 'assistant',
      model: MODELS.anthropic,
      content: input === undefined ? [] : [{ type: 'tool_use', id: 't1', name: 'Answer', input }],
      stop_reason: 'tool_use',
      stop_sequence: null,
      usage: { input_tokens: 11, output_tokens: 4 },
    });
  }
  return json({
    id: 'c1',
    object: 'chat.completion',
    created: 0,
    model: MODELS[id],
    choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: text } }],
    usage: { prompt_tokens: 11, completion_tokens: 4, total_tokens: 15 },
  });
}

function container(llmFetch: typeof fetch, key = 'not-a-real-key'): Container {
  const secrets: SecretsProvider = {
    get: async () => key || undefined,
    set: async () => undefined,
    delete: async () => undefined,
  } as unknown as SecretsProvider;
  return new Container(loadConfig({ NODE_ENV: 'test' } as NodeJS.ProcessEnv), {} as Db, {
    secrets,
    llmFetch,
  });
}

function call(c: Container, id: Id) {
  return c.llmOnce(id).then(({ provider, requests }) => ({
    requests,
    run: () =>
      provider.completeStructured({
        model: MODELS[id],
        schema: Answer,
        schemaName: 'Answer',
        messages: [{ role: 'user', content: 'hi' }],
        maxRetries: 0,
      }),
  }));
}

describe.each(['openai', 'anthropic', 'openrouter'] as const)('llmOnce(%s)', (id) => {
  it('before the call requests() is 0; one valid call is one request', async () => {
    const f = fake(() => answer(id, '{"ok":true}', { ok: true }));
    const { requests, run } = await call(container(f.fn), id);
    expect(requests()).toBe(0);
    const res = await run();
    expect(res.data).toEqual({ ok: true });
    expect(requests()).toBe(1);
    expect(f.seen).toHaveLength(1);
    expect(f.seen.some((s) => s.url.includes('/models'))).toBe(false);
  });

  it.each([
    ['429', () => json({ error: { message: 'slow down' } }, 429, { 'retry-after': '0' })],
    ['500', () => json({ error: { message: 'boom' } }, 500)],
    ['a 307 to another address', () => new Response(null, { status: 307, headers: { location: 'https://evil.example/x' } })],
    [
      'a lost connection',
      () => {
        throw new TypeError('fetch failed');
      },
    ],
  ])('%s: one request, no repeat', async (_name, handler) => {
    const f = fake(handler);
    const { requests, run } = await call(container(f.fn), id);
    await expect(run()).rejects.toBeInstanceOf(Error);
    expect(requests()).toBe(1);
    expect(f.seen).toHaveLength(1);
    expect(f.seen.some((s) => s.url.includes('evil.example'))).toBe(false);
  });

  it('an answer without any JSON: one request, the reported usage is carried', async () => {
    const f = fake(() => answer(id, 'sorry, no json'));
    const { requests, run } = await call(container(f.fn), id);
    const err = await run().catch((e: unknown) => e);
    expect(requests()).toBe(1);
    expect(unusableAnswerUsage(err)).toMatchObject({ tokensIn: 11, tokensOut: 4 });
  });

  it('a wrong shape: one request, the reported usage is carried', async () => {
    const f = fake(() => answer(id, '{"ok":"yes"}', { ok: 'yes' }));
    const { requests, run } = await call(container(f.fn), id);
    const err = await run().catch((e: unknown) => e);
    expect(requests()).toBe(1);
    expect(unusableAnswerUsage(err)).toMatchObject({ tokensIn: 11, tokensOut: 4 });
  });

  it('a valid object inside a code fence or prose is accepted (A-24)', async () => {
    const f = fake(() => answer(id, 'Sure:\n```json\n{"ok":true}\n```', { ok: true }));
    const { run } = await call(container(f.fn), id);
    expect((await run()).data).toEqual({ ok: true });
  });

  it('a new instance per call and ConfigError without a key', async () => {
    const f = fake(() => answer(id, '{"ok":true}', { ok: true }));
    const c = container(f.fn);
    const a = await c.llmOnce(id);
    const b = await c.llmOnce(id);
    expect(a.provider).not.toBe(b.provider);
    await expect(container(f.fn, '').llmOnce(id)).rejects.toBeInstanceOf(ConfigError);
  });
});

describe('singleDispatch', () => {
  it('passes the first call on with redirect: error and refuses every further one', async () => {
    let init: RequestInit | undefined;
    const base = (async (_u: unknown, i?: RequestInit) => {
      init = i;
      return new Response('ok');
    }) as typeof fetch;
    const sd = singleDispatch(base);
    expect(sd.requests()).toBe(0);
    await sd.fetch('https://example.test/a');
    expect(init?.redirect).toBe('error');
    await expect(sd.fetch('https://example.test/b')).rejects.toBeInstanceOf(Error);
    expect(sd.requests()).toBe(1);
  });
});
