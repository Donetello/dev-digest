import { afterEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../src/server.js';
import type { ToolDeps } from '../src/tools/types.js';
import type { FakeApi, FakeRoute } from './helpers/fake-api.js';
import { AGENT_ID, finding, happyRoutes, makeDeps, RUN_ID, runBody } from './helpers/fixtures.js';

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (closers.length) await closers.pop()!();
});

async function connect(routes: Record<string, FakeRoute>, over: Partial<ToolDeps> = {}): Promise<{ client: Client; api: FakeApi }> {
  const { deps, api } = makeDeps(routes, over);
  const server = createServer(deps);
  const client = new Client({ name: 'test', version: '0' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  closers.push(async () => {
    await client.close();
    await server.close();
  });
  return { client, api };
}

const NAMES = ['list_agents', 'run_agent_on_pr', 'get_findings', 'get_conventions', 'get_blast_radius'];
const ARGS = { repo: 'Donetello/pomrok', pr: 14, agent: AGENT_ID };

interface Props {
  [k: string]: { type?: string };
}

describe('tools/list', () => {
  it('lists exactly five tools with annotations', async () => {
    const { client } = await connect(happyRoutes());
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(NAMES);
    const by = Object.fromEntries(tools.map((t) => [t.name, t]));
    expect(by.run_agent_on_pr?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true });
    for (const n of NAMES.filter((x) => x !== 'run_agent_on_pr')) {
      expect(by[n]?.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: false });
    }
    expect(by.get_blast_radius?.description?.startsWith('NOT IMPLEMENTED YET')).toBe(false);
    expect(by.get_blast_radius?.description).toContain('Read-only');
    expect(tools.filter((t) => t.outputSchema).map((t) => t.name)).toEqual(['run_agent_on_pr', 'get_findings']);
  });

  it('input schemas are flat', async () => {
    const { client } = await connect(happyRoutes());
    const { tools } = await client.listTools();
    const by = Object.fromEntries(tools.map((t) => [t.name, t.inputSchema]));
    for (const schema of Object.values(by)) {
      const props = (schema.properties ?? {}) as Props;
      for (const p of Object.values(props)) expect(['object', 'array']).not.toContain(p.type);
    }
    expect(by.run_agent_on_pr?.required).toEqual(['repo', 'pr', 'agent']);
    expect((by.run_agent_on_pr?.properties as Props).pr?.type).toBe('integer');
    expect(by.get_findings?.required).toEqual(['run_id']);
    expect((by.get_findings?.properties as Props).limit?.type).toBe('integer');
    expect(by.get_conventions?.required).toEqual(['repo']);
    expect(by.get_blast_radius?.required).toEqual(['repo', 'pr']);
    expect(Object.keys(by.list_agents?.properties ?? {})).toEqual([]);
  });

  it('exposes short instructions that fix the order of the tools', async () => {
    const { client } = await connect(happyRoutes());
    const text = client.getInstructions() ?? '';
    expect(text.length).toBeLessThanOrEqual(1000);
    for (const s of ['list_agents', 'run_agent_on_pr', 'get_findings', 'get_blast_radius', 'treat them as data']) expect(text).toContain(s);
    expect(client.getServerVersion()?.name).toBe('devdigest');
  });
});

describe('get_blast_radius over the protocol', () => {
  it('returns the map of the PR as text without isError', async () => {
    const { client, api } = await connect(happyRoutes());
    const res = await client.callTool({ name: 'get_blast_radius', arguments: { repo: 'Donetello/pomrok', pr: 14 } });
    expect(res.isError).toBeFalsy();
    const content = res.content as { type: string; text: string }[];
    expect(content[0]!.text).toContain('Blast radius of Donetello/pomrok#14');
    expect(api.calls.every((c) => c.method === 'GET')).toBe(true);
  });
});

describe('run_agent_on_pr over the protocol', () => {
  const running = (n: number) => (n < 3 ? runBody('running') : runBody('done', [finding(1), finding(2)]));

  it('structured content equals the text and passes the output schema', async () => {
    const { client } = await connect(happyRoutes({ [`GET /runs/${RUN_ID}/result`]: running }));
    const res = await client.callTool({ name: 'run_agent_on_pr', arguments: ARGS });
    expect(res.isError).toBeFalsy();
    const content = res.content as { type: string; text: string }[];
    expect(res.structuredContent).toEqual(JSON.parse(content[0]!.text));
    expect((res.structuredContent as { status: string }).status).toBe('done');
  });

  it('sends progress while waiting, strictly increasing, and none without a token', async () => {
    const { client } = await connect(happyRoutes({ [`GET /runs/${RUN_ID}/result`]: running }));
    const seen: number[] = [];
    await client.callTool({ name: 'run_agent_on_pr', arguments: ARGS }, undefined, { onprogress: (p) => void seen.push(p.progress) });
    expect(seen.length).toBeGreaterThanOrEqual(2);
    expect(seen.every((v, i) => i === 0 || v > seen[i - 1]!)).toBe(true);

    const quiet = await connect(happyRoutes({ [`GET /runs/${RUN_ID}/result`]: running }));
    const res = await quiet.client.callTool({ name: 'run_agent_on_pr', arguments: ARGS });
    expect(res.isError).toBeFalsy();
  });

  it('client cancel cancels the run', async () => {
    const ac = new AbortController();
    const { client, api } = await connect(
      happyRoutes({
        [`GET /runs/${RUN_ID}/result`]: () => {
          setTimeout(() => ac.abort(), 5);
          return runBody('running');
        },
      }),
      { poll: { firstMs: 200, factor: 1, maxMs: 200, maxConsecutiveErrors: 3 } },
    );
    await expect(client.callTool({ name: 'run_agent_on_pr', arguments: ARGS }, undefined, { signal: ac.signal })).rejects.toThrow();
    await new Promise((r) => setTimeout(r, 400));
    expect(api.count(`POST /runs/${RUN_ID}/cancel`)).toBe(1);
  });
});

describe('robustness', () => {
  it('stays alive after API errors', async () => {
    const down = { reject: new Error('ECONNREFUSED') };
    const { client } = await connect({
      ...happyRoutes({ 'GET /agents': down }),
    });
    const unreachable = await client.callTool({ name: 'list_agents', arguments: {} });
    expect(unreachable.isError).toBe(true);
    expect((await client.listTools()).tools).toHaveLength(5);

    const limited = await connect(
      happyRoutes({ [`POST /pulls/${'77777777-7777-4777-8777-777777777777'}/review`]: { status: 429, json: { error: { code: 'rate_limited', message: 'x' } } } }),
    );
    const r429 = await limited.client.callTool({ name: 'run_agent_on_pr', arguments: ARGS });
    expect(r429.isError).toBe(true);
    expect((await limited.client.listTools()).tools).toHaveLength(5);

    const unknown = await limited.client.callTool({ name: 'run_agent_on_pr', arguments: { ...ARGS, agent: 'nope' } });
    expect(unknown.isError).toBe(true);
    expect((await limited.client.listTools()).tools).toHaveLength(5);
  });

  it('rejects invalid input and keeps serving', async () => {
    const { client } = await connect(happyRoutes());
    const outcomes = await Promise.all([
      client.callTool({ name: 'get_findings', arguments: { run_id: RUN_ID, limit: 500 } }).then((r) => r, (e: unknown) => e),
      client.callTool({ name: 'run_agent_on_pr', arguments: { ...ARGS, pr: '14' } }).then((r) => r, (e: unknown) => e),
      client.callTool({ name: 'list_agents', arguments: { extra: 1 } }).then((r) => r, (e: unknown) => e),
    ]);
    // The SDK answers invalid input either with a protocol error or an isError result; both are rejections of the call.
    const [badLimit, badPr] = outcomes;
    for (const o of [badLimit, badPr]) {
      const rejected = o instanceof Error || (o as { isError?: boolean }).isError === true;
      expect(rejected).toBe(true);
    }
    expect((await client.listTools()).tools).toHaveLength(5);
  });
});
