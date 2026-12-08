import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { LLMProvider } from '@devdigest/shared';
import { MockLLMProvider } from '../src/adapters/mocks.js';
import { ConventionsService } from '../src/modules/conventions/service.js';
import type { ConventionsRepo, Log } from '../src/modules/conventions/ports.js';
import type { ConventionRecord, NewConvention } from '../src/modules/conventions/domain.js';
import { AppError, NotFoundError, ValidationError } from '../src/platform/errors.js';

const WS = 'ws1';
const REPO = 'repo1';

/** In-memory ConventionsRepo built from domain types only. */
class MemoryConventionsRepo implements ConventionsRepo {
  rows = new Map<string, ConventionRecord>();
  clonePath: string | null = null;
  repoKnown = true;
  modelChoice: { provider: 'openai' | 'anthropic' | 'openrouter'; model: string } | undefined = {
    provider: 'anthropic',
    model: 'claude-test',
  };
  private seq = 0;

  async getRepo(ws: string, repoId: string) {
    return this.repoKnown && ws === WS && repoId === REPO ? { id: repoId, clonePath: this.clonePath } : undefined;
  }
  async getModelChoice() {
    return this.modelChoice;
  }
  async list(ws: string, repoId: string) {
    return [...this.rows.values()]
      .filter((r) => r.workspaceId === ws && r.repoId === repoId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((r) => ({ ...r }));
  }
  async replacePending(ws: string, repoId: string, rows: NewConvention[]) {
    for (const [id, r] of this.rows) {
      if (r.workspaceId === ws && r.repoId === repoId && !r.accepted && !r.rejected) this.rows.delete(id);
    }
    for (const n of rows) {
      const rec: ConventionRecord = {
        ...n,
        id: `c${++this.seq}`,
        workspaceId: ws,
        repoId,
        accepted: false,
        rejected: false,
        createdAt: new Date(Date.now() + this.seq),
      };
      this.rows.set(rec.id, rec);
    }
  }
  async get(ws: string, id: string) {
    const r = this.rows.get(id);
    return r && r.workspaceId === ws ? { ...r } : undefined;
  }
  async update(ws: string, id: string, patch: { rule?: string; accepted?: boolean; rejected?: boolean }) {
    const r = this.rows.get(id);
    if (!r || r.workspaceId !== ws) return undefined;
    Object.assign(r, patch);
    return { ...r };
  }
}

const A_TS = 'export function alpha() {\n  return 1;\n}\n';
const B_TS = 'export const beta = () => {\n  return computeTwo();\n};\n';

const cand = (rule: string, path: string, snippet: string) => ({
  rule,
  category: 'style',
  evidence_path: path,
  evidence_snippet: snippet,
  confidence: 0.8,
});

const GROUNDED = cand('Use named exports', 'src/a.ts', 'export function alpha() {');
const SECOND = cand('Arrow functions for consts', 'src/b.ts', 'export const beta = () => {');
const FIXTURE = {
  candidates: [
    GROUNDED,
    cand('Invented rule', 'src/a.ts', 'this line is not in the file'),
    cand('Escaping rule', '../outside.ts', 'export function alpha() {'),
  ],
};

describe('ConventionsService', () => {
  let dir: string;
  let repo: MemoryConventionsRepo;
  let samples: string[];

  const build = (llm: LLMProvider, log?: Log) =>
    new ConventionsService(
      {
        conventions: repo,
        repoIntel: { getConventionSamples: async () => samples },
        llm: async () => llm,
      },
      log,
    );
  const mock = (fixture: unknown) =>
    new MockLLMProvider('openai', { structuredBySchema: { ConventionExtraction: fixture } });

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'conventions-'));
    await mkdir(join(dir, 'src'));
    await writeFile(join(dir, 'src', 'a.ts'), A_TS);
    await writeFile(join(dir, 'src', 'b.ts'), B_TS);
    await writeFile(join(dir, 'tsconfig.json'), '{"compilerOptions":{"strict":true}}');
    repo = new MemoryConventionsRepo();
    repo.clonePath = dir;
    samples = ['src/a.ts', 'src/b.ts'];
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('extract keeps only the grounded candidate and makes one model call', async () => {
    const llm = mock(FIXTURE);
    const res = await build(llm).extract(WS, REPO);
    expect(res.candidates).toHaveLength(1);
    expect(res.candidates[0]!).toMatchObject({ rule: 'Use named exports', evidencePath: 'src/a.ts', evidenceStartLine: 1 });
    expect(res.lastScanAt).toBeInstanceOf(Date);

    const calls = llm.calls.filter((c) => c.method === 'completeStructured');
    expect(calls).toHaveLength(1);
    const req = calls[0]!.req as { model: string; schemaName: string; messages: { role: string; content: string }[] };
    expect(req.model).toBe('claude-test');
    expect(req.schemaName).toBe('ConventionExtraction');
    const user = req.messages.find((m) => m.role === 'user')!.content;
    expect(user).toContain('src/a.ts');
    expect(user).toContain('src/b.ts');
    expect(user).toContain('tsconfig.json');
  });

  it('sends the timeout and retry budget with the request', async () => {
    const llm = mock(FIXTURE);
    await build(llm).extract(WS, REPO);
    const req = llm.calls.find((c) => c.method === 'completeStructured')!.req as { timeoutMs: number; maxRetries: number };
    expect(req.timeoutMs).toBe(180_000);
    expect(req.maxRetries).toBe(1);
  });

  it('extract reports proposed and kept counts; list reports none', async () => {
    const svc = build(mock(FIXTURE));
    const res = await svc.extract(WS, REPO);
    expect(res.scan).toEqual({ proposed: 3, kept: 1, files: 3 });
    expect((await svc.list(WS, REPO)).scan).toBeUndefined();
  });

  it('a scan where nothing is grounded reports kept 0 and keeps decided rows', async () => {
    const svc = build(mock({ candidates: [GROUNDED] }));
    const first = (await svc.extract(WS, REPO)).candidates[0]!;
    await svc.update(WS, first.id, { decision: 'accepted' });
    const ungrounded = { candidates: [cand('A', 'src/a.ts', 'nope nope nope nope'), cand('B', 'src/b.ts', 'also not there')] };
    const res = await build(mock(ungrounded)).extract(WS, REPO);
    expect(res.scan).toMatchObject({ proposed: 2, kept: 0 });
    expect(res.candidates.map((c) => c.id)).toEqual([first.id]);
  });

  it('keeps a candidate whose evidence is a line of a config file', async () => {
    const tsconfig = cand('Strict mode on', 'tsconfig.json', '{"compilerOptions":{"strict":true}}');
    const res = await build(mock({ candidates: [tsconfig] })).extract(WS, REPO);
    expect(res.candidates).toHaveLength(1);
    expect(res.candidates[0]!).toMatchObject({ evidencePath: 'tsconfig.json', evidenceStartLine: 1 });
  });

  it('logs the original upstream error', async () => {
    const original = new Error('boom');
    const failing = {
      id: 'openai',
      completeStructured: async () => {
        throw original;
      },
    } as unknown as LLMProvider;
    const errors: unknown[] = [];
    await expect(build(failing, { error: (o) => void errors.push(o) }).extract(WS, REPO)).rejects.toMatchObject({
      code: 'extraction_failed',
    });
    expect(errors).toContain(original);
  });

  it('falls back to the registry model when no choice is stored', async () => {
    repo.modelChoice = undefined;
    const llm = mock(FIXTURE);
    await build(llm).extract(WS, REPO);
    const req = llm.calls.find((c) => c.method === 'completeStructured')!.req as { model: string };
    expect(req.model).toBe('gpt-5.4');
  });

  it('keeps decided rows on a rescan and adds only the new rule', async () => {
    const svc = build(mock({ candidates: [GROUNDED, SECOND] }));
    const first = await svc.extract(WS, REPO);
    expect(first.candidates).toHaveLength(2);
    const [a, b] = first.candidates as [ConventionRecord, ConventionRecord];
    await svc.update(WS, a.id, { decision: 'accepted' });
    await svc.update(WS, b.id, { decision: 'rejected' });

    const third = cand('Prefer const', 'src/b.ts', 'return computeTwo();');
    const again = await build(mock({ candidates: [GROUNDED, SECOND, third] })).extract(WS, REPO);
    expect(again.candidates).toHaveLength(3);
    const byId = new Map(again.candidates.map((c) => [c.id, c]));
    expect(byId.get(a.id)).toMatchObject({ accepted: true, rejected: false });
    expect(byId.get(b.id)).toMatchObject({ accepted: false, rejected: true });
    const added = again.candidates.filter((c) => c.id !== a.id && c.id !== b.id);
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ rule: 'Prefer const', accepted: false, rejected: false });
  });

  it('rejects with repo_not_cloned when there is no clone', async () => {
    repo.clonePath = null;
    const llm = mock(FIXTURE);
    await expect(build(llm).extract(WS, REPO)).rejects.toMatchObject({ code: 'repo_not_cloned', statusCode: 409 });
    expect(llm.calls).toHaveLength(0);
  });

  it('rejects an unknown repo with NotFoundError', async () => {
    repo.repoKnown = false;
    await expect(build(mock(FIXTURE)).extract(WS, REPO)).rejects.toBeInstanceOf(NotFoundError);
    await expect(build(mock(FIXTURE)).list(WS, REPO)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('rejects with repo_not_indexed when there are no samples', async () => {
    samples = [];
    const llm = mock(FIXTURE);
    await expect(build(llm).extract(WS, REPO)).rejects.toMatchObject({ code: 'repo_not_indexed', statusCode: 409 });
    expect(llm.calls).toHaveLength(0);
  });

  it('rejects with repo_not_indexed when no sample is readable', async () => {
    samples = ['src/missing.ts'];
    const llm = mock(FIXTURE);
    await expect(build(llm).extract(WS, REPO)).rejects.toMatchObject({ code: 'repo_not_indexed' });
    expect(llm.calls).toHaveLength(0);
  });

  it('maps an LLM failure to extraction_failed and leaves rows untouched', async () => {
    const ok = build(mock({ candidates: [GROUNDED] }));
    const before = (await ok.extract(WS, REPO)).candidates;
    const failing: LLMProvider = {
      id: 'openai',
      listModels: async () => [],
      complete: async () => {
        throw new Error('unused');
      },
      completeStructured: async () => {
        throw new Error('boom');
      },
      embed: async () => [],
    } as unknown as LLMProvider;
    const err = await build(failing)
      .extract(WS, REPO)
      .catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err).toMatchObject({ code: 'extraction_failed', statusCode: 502 });
    expect(err.message).toContain('boom');
    expect(await repo.list(WS, REPO)).toEqual(before);
  });

  it('maps a provider resolution failure to extraction_failed', async () => {
    const svc = new ConventionsService({
      conventions: repo,
      repoIntel: { getConventionSamples: async () => samples },
      llm: async () => {
        throw new Error('missing API key');
      },
    });
    await expect(svc.extract(WS, REPO)).rejects.toMatchObject({ code: 'extraction_failed' });
  });

  it('list returns the rows and the newest createdAt, or null when empty', async () => {
    const svc = build(mock({ candidates: [GROUNDED, SECOND] }));
    expect(await svc.list(WS, REPO)).toEqual({ candidates: [], lastScanAt: null });
    const { candidates } = await svc.extract(WS, REPO);
    const res = await svc.list(WS, REPO);
    expect(res.candidates).toHaveLength(2);
    expect(res.lastScanAt).toEqual(candidates[1]!.createdAt);
  });

  it('update flips an accepted row to rejected', async () => {
    const svc = build(mock({ candidates: [GROUNDED] }));
    const c = (await svc.extract(WS, REPO)).candidates[0]!;
    await svc.update(WS, c.id, { decision: 'accepted' });
    const out = await svc.update(WS, c.id, { decision: 'rejected' });
    expect(out).toMatchObject({ accepted: false, rejected: true });
  });

  it('update stores a trimmed rule, rejects a blank one and an unknown id', async () => {
    const svc = build(mock({ candidates: [GROUNDED] }));
    const c = (await svc.extract(WS, REPO)).candidates[0]!;
    expect((await svc.update(WS, c.id, { rule: '  New rule  ' })).rule).toBe('New rule');
    await expect(svc.update(WS, c.id, { rule: '  ' })).rejects.toBeInstanceOf(ValidationError);
    expect(await svc.update(WS, c.id, {})).toMatchObject({ id: c.id, rule: 'New rule' });
    await expect(svc.update(WS, 'nope', { decision: 'accepted' })).rejects.toMatchObject({
      message: 'Convention not found',
    });
  });
});
