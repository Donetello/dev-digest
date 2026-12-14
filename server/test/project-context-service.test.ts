import { describe, it, expect } from 'vitest';
import { ProjectContextService } from '../src/modules/project-context/service.js';
import type { ProjectContextRepo, SetOwner } from '../src/modules/project-context/ports.js';
import { MockCommittedFileReader } from '../src/adapters/mocks.js';
import { NotFoundError, ValidationError } from '../src/platform/errors.js';

const WS = 'ws1';
const REPO = 'repo1';

/** In-memory port built from domain types only. */
class MemoryRepo implements ProjectContextRepo {
  clonePath: string | null = '/clone';
  sets = new Map<string, string[]>(); // `${kind}:${id}` -> paths of REPO
  skillsOf = new Map<string, { id: string; name: string }[]>();
  usageRows: { agentId: string; path: string }[] = [];
  owners = new Set(['agent:A', 'skill:S1', 'skill:S2']);

  async getRepo(workspaceId: string, repoId: string) {
    return workspaceId === WS && repoId === REPO ? { id: REPO, clonePath: this.clonePath } : undefined;
  }
  async ownerExists(workspaceId: string, owner: SetOwner) {
    return workspaceId === WS && this.owners.has(`${owner.kind}:${owner.id}`);
  }
  async activeSkills(agentId: string) {
    return this.skillsOf.get(agentId) ?? [];
  }
  async pathsOf(kind: SetOwner['kind'], ids: string[], repoId: string) {
    const out = new Map<string, string[]>();
    if (repoId !== REPO) return out;
    for (const id of ids) {
      const p = this.sets.get(`${kind}:${id}`);
      if (p && p.length) out.set(id, p);
    }
    return out;
  }
  async replacePaths(owner: SetOwner, _repoId: string, next: string[], check: (current: string[]) => void) {
    check(this.sets.get(`${owner.kind}:${owner.id}`) ?? []);
    this.sets.set(`${owner.kind}:${owner.id}`, next);
  }
  async usage() {
    return this.usageRows;
  }
}

function setup(files: Record<string, string | { state: 'unreadable' }> = {}) {
  const repo = new MemoryRepo();
  const reader = new MockCommittedFileReader(files);
  const service = new ProjectContextService({ projectContextRepo: repo, committedFiles: reader });
  return { repo, reader, service };
}

const text = (tokens: number) => 'x'.repeat(tokens * 4);

describe('ProjectContextService.list', () => {
  it('lists the documents with tokens, state and used_by; the total sums the ok ones (AC-1..4, 14, 15)', async () => {
    const { service, repo } = setup({
      'specs/a.md': text(100),
      'docs/b.md': text(200),
      'docs/link.md': { state: 'unreadable' },
      'specs/big.md': 'x'.repeat(262_145),
      'README.md': 'out',
    });
    repo.usageRows = [
      { agentId: 'A', path: 'specs/a.md' },
      { agentId: 'B', path: 'specs/a.md' },
      { agentId: 'A', path: 'specs/a.md' },
    ];
    const res = await service.list(WS, REPO);
    expect(res.status).toBe('ready');
    expect(res.documents.map((d) => [d.path, d.state, d.tokens, d.usedBy])).toEqual([
      ['specs/a.md', 'ok', 100, 2],
      ['specs/big.md', 'too_large', null, 0],
      ['docs/b.md', 'ok', 200, 0],
      ['docs/link.md', 'unreadable', null, 0],
    ]);
    expect(res.tokensTotal).toBe(300);
    expect(res.commit).toMatch(/^[0-9a-f]{40}$/);
  });

  it('is not_cloned when the stored clone path is null or the reader finds no clone (AC-13)', async () => {
    const a = setup({ 'specs/a.md': 'x' });
    a.repo.clonePath = null;
    expect(await a.service.list(WS, REPO)).toEqual({ status: 'not_cloned', commit: null, documents: [], tokensTotal: 0 });
    expect(a.reader.calls).toEqual([]);

    const b = setup({ 'specs/a.md': 'x' });
    b.reader.cloned = false;
    expect((await b.service.list(WS, REPO)).status).toBe('not_cloned');
  });

  it('404 for an unknown repository', async () => {
    await expect(setup().service.list(WS, 'nope')).rejects.toBeInstanceOf(NotFoundError);
    await expect(setup().service.list('other', REPO)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('ProjectContextService.document (AC-12)', () => {
  it('returns the text of a listed path and null for a document that is not ok', async () => {
    const { service } = setup({ 'specs/a.md': 'hello', 'docs/link.md': { state: 'unreadable' } });
    expect(await service.document(WS, REPO, 'specs/a.md')).toMatchObject({ state: 'ok', content: 'hello', tokens: 2 });
    expect(await service.document(WS, REPO, 'docs/link.md')).toMatchObject({ state: 'unreadable', content: null });
  });

  it.each(['../../.env', 'README.md', 'specs/gone.md', '/etc/passwd', 'specs/../README.md'])(
    '404 for %s',
    async (path) => {
      const { service } = setup({ 'specs/a.md': 'hello', 'README.md': 'secret' });
      await expect(service.document(WS, REPO, path)).rejects.toBeInstanceOf(NotFoundError);
    },
  );
});

describe('ProjectContextService sets', () => {
  const FILES = { 'specs/a.md': text(100), 'specs/b.md': text(200), 'docs/c.md': text(50) };

  it('an agent: inherited has the skill names, not the own paths; total counts each path once (AC-35)', async () => {
    const { service, repo } = setup(FILES);
    repo.sets.set('agent:A', ['specs/a.md', 'specs/b.md']);
    repo.sets.set('skill:S1', ['specs/b.md', 'docs/c.md']);
    repo.sets.set('skill:S2', ['docs/c.md']);
    repo.skillsOf.set('A', [
      { id: 'S1', name: 'first' },
      { id: 'S2', name: 'second' },
    ]);
    const view = await service.getSet(WS, { kind: 'agent', id: 'A' }, REPO);
    expect(view.attached.map((a) => a.path)).toEqual(['specs/a.md', 'specs/b.md']);
    expect(view.inherited).toEqual([{ path: 'docs/c.md', state: 'ok', tokens: 50, skills: ['first', 'second'] }]);
    expect(view.tokensTotal).toBe(350);
  });

  it('an agent without own paths still inherits from every active skill', async () => {
    const { service, repo } = setup(FILES);
    repo.sets.set('skill:S1', ['specs/a.md']);
    repo.skillsOf.set('A', [{ id: 'S1', name: 'first' }]);
    const view = await service.getSet(WS, { kind: 'agent', id: 'A' }, REPO);
    expect(view.attached).toEqual([]);
    expect(view.inherited).toEqual([{ path: 'specs/a.md', state: 'ok', tokens: 100, skills: ['first'] }]);
    expect(view.tokensTotal).toBe(100);
  });

  it('a skill: the total is the readable documents only (AC-36)', async () => {
    const { service, repo } = setup(FILES);
    repo.sets.set('skill:S1', ['specs/a.md', 'specs/b.md', 'specs/gone.md']);
    const view = await service.getSet(WS, { kind: 'skill', id: 'S1' }, REPO);
    expect(view.attached.map((a) => [a.path, a.state])).toEqual([
      ['specs/a.md', 'ok'],
      ['specs/b.md', 'ok'],
      ['specs/gone.md', 'missing'],
    ]);
    expect(view.tokensTotal).toBe(300);
    expect(view.inherited).toBeUndefined();
  });

  it('put stores the order and answers with the new set; a missing path may stay while others change (AC-32)', async () => {
    const { service, repo } = setup(FILES);
    repo.sets.set('agent:A', ['specs/gone.md', 'specs/a.md']);
    const view = await service.putSet(WS, { kind: 'agent', id: 'A' }, REPO, ['specs/gone.md', 'docs/c.md', 'specs/a.md']);
    expect(repo.sets.get('agent:A')).toEqual(['specs/gone.md', 'docs/c.md', 'specs/a.md']);
    expect(view.attached[0]).toEqual({ path: 'specs/gone.md', state: 'missing', tokens: null });
    expect(view.tokensTotal).toBe(150);
  });

  it.each([
    ['a missing path', 'specs/new-gone.md'],
    ['a too large path', 'specs/big.md'],
    ['an unreadable path', 'docs/link.md'],
  ])('put refuses %s with a validation error naming it and keeps the set (AC-31)', async (_n, path) => {
    const { service, repo } = setup({ ...FILES, 'specs/big.md': 'x'.repeat(262_145), 'docs/link.md': { state: 'unreadable' } });
    repo.sets.set('skill:S1', ['specs/a.md']);
    const err = await service.putSet(WS, { kind: 'skill', id: 'S1' }, REPO, ['specs/a.md', path]).catch((e) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect(err.message).toContain(path);
    expect(repo.sets.get('skill:S1')).toEqual(['specs/a.md']);
  });

  it('404 for an unknown agent, skill or repository', async () => {
    const { service } = setup(FILES);
    await expect(service.getSet(WS, { kind: 'agent', id: 'nope' }, REPO)).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.getSet(WS, { kind: 'skill', id: 'nope' }, REPO)).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.putSet(WS, { kind: 'agent', id: 'A' }, 'nope', [])).rejects.toBeInstanceOf(NotFoundError);
  });

  it('reads the clone once per call', async () => {
    const { service, repo, reader } = setup(FILES);
    repo.sets.set('agent:A', ['specs/a.md']);
    await service.getSet(WS, { kind: 'agent', id: 'A' }, REPO);
    expect(reader.calls).toHaveLength(1);
    await service.putSet(WS, { kind: 'agent', id: 'A' }, REPO, ['specs/a.md', 'specs/b.md']);
    expect(reader.calls).toHaveLength(2);
  });
});

describe('ProjectContextService.forRun (AC-41, AC-47)', () => {
  const run = { workspaceId: WS, repoId: REPO, agentId: 'A' };

  it('own documents first, then the skills in order, each path once', async () => {
    const { service, repo } = setup({ 'specs/a.md': 'aaaa', 'specs/b.md': 'bbbbbbbb', 'specs/c.md': 'cc' });
    repo.sets.set('agent:A', ['specs/a.md', 'specs/b.md']);
    repo.sets.set('skill:S1', ['specs/b.md', 'specs/c.md']);
    repo.sets.set('skill:S2', ['specs/d.md']); // skill 2 is not active: its id is not passed
    const res = await service.forRun({ ...run, skillIds: ['S1'] });
    expect(res.documents).toEqual([
      { path: 'specs/a.md', text: 'aaaa', tokens: 1 },
      { path: 'specs/b.md', text: 'bbbbbbbb', tokens: 2 },
      { path: 'specs/c.md', text: 'cc', tokens: 1 },
    ]);
    expect(res.skipped).toEqual([]);
    expect(res.summary).toBe('Project context: 3 of 3 documents loaded — specs/a.md, specs/b.md, specs/c.md (≈4 tokens)');
  });

  it('skips each reason and goes on with the good ones', async () => {
    const { service, repo } = setup({
      'specs/ok.md': 'fine',
      'specs/empty.md': '',
      'specs/big.md': 'x'.repeat(262_145),
      'specs/link.md': { state: 'unreadable' },
    });
    repo.sets.set('agent:A', ['specs/ok.md', 'specs/gone.md', 'specs/big.md', 'specs/link.md', 'specs/empty.md']);
    const res = await service.forRun({ ...run, skillIds: [] });
    expect(res.documents.map((d) => d.path)).toEqual(['specs/ok.md']);
    expect(res.skipped).toEqual([
      { path: 'specs/gone.md', reason: 'missing' },
      { path: 'specs/big.md', reason: 'too large' },
      { path: 'specs/link.md', reason: 'unreadable' },
      { path: 'specs/empty.md', reason: 'empty' },
    ]);
    expect(res.summary).toContain('1 of 5 documents loaded');
    expect(res.summary).toContain('; skipped: specs/gone.md (missing), specs/big.md (too large)');
  });

  it('nothing attached: no read at all', async () => {
    const { service, reader } = setup({ 'specs/a.md': 'x' });
    const res = await service.forRun({ ...run, skillIds: [] });
    expect(res).toEqual({ documents: [], skipped: [], summary: 'Project context: none attached' });
    expect(reader.calls).toEqual([]);
  });

  it('a repository without a clone skips everything as "repository not cloned"', async () => {
    const { service, repo } = setup({ 'specs/a.md': 'x' });
    repo.sets.set('agent:A', ['specs/a.md']);
    repo.clonePath = null;
    const res = await service.forRun({ ...run, skillIds: [] });
    expect(res.documents).toEqual([]);
    expect(res.skipped).toEqual([{ path: 'specs/a.md', reason: 'repository not cloned' }]);
  });

  it('a reader that rejects makes every document unreadable and never throws', async () => {
    const { service, repo, reader } = setup({ 'specs/a.md': 'x' });
    repo.sets.set('agent:A', ['specs/a.md', 'docs/b.md']);
    reader.failWith = new Error('git exploded');
    const res = await service.forRun({ ...run, skillIds: [] });
    expect(res.documents).toEqual([]);
    expect(res.skipped.map((s) => s.reason)).toEqual(['unreadable', 'unreadable']);
    expect(res.summary).not.toContain('exploded');
  });
});
