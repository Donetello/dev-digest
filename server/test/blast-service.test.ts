import { describe, it, expect } from 'vitest';
import { BlastService } from '../src/modules/blast/service.js';
import { buildBlastView, type BlastSource } from '../src/modules/blast/domain.js';
import type { BlastDeps, BlastRepo } from '../src/modules/blast/ports.js';
import { NotFoundError } from '../src/platform/errors.js';

const WS = 'ws1';
const OTHER_WS = 'ws2';

class MemoryRepo implements BlastRepo {
  constructor(private files: string[]) {}
  async getPull(workspaceId: string, prId: string) {
    return workspaceId === WS && prId === 'pr1' ? { id: 'pr1', repoId: 'repo1' } : undefined;
  }
  async listChangedFiles() {
    return this.files;
  }
}

const SOURCE: BlastSource = {
  changedSymbols: [{ file: 'src/lib.ts', name: 'a', kind: 'function' }],
  callers: [{ file: 'src/x.ts', symbol: 'fn', viaSymbol: 'a', line: 3, rank: 1 }],
  impactedEndpoints: [],
  degraded: false,
};

function setup(opts: { files?: string[]; source?: BlastSource; sha?: string } = {}) {
  const calls: Array<{ repoId: string; files: string[] }> = [];
  const logs: Array<{ obj: Record<string, unknown>; msg?: string }> = [];
  const deps: BlastDeps = {
    blast: new MemoryRepo(opts.files ?? ['src/lib.ts']),
    repoIntel: {
      async getBlastRadius(repoId, files) {
        calls.push({ repoId, files });
        return opts.source ?? SOURCE;
      },
      async getIndexState() {
        return { lastIndexedSha: opts.sha ?? 'sha1' };
      },
    },
  };
  const service = new BlastService(deps, {
    info: (obj, msg) => logs.push({ obj: obj as Record<string, unknown>, msg }),
  });
  return { service, calls, logs };
}

describe('BlastService.get', () => {
  it('unknown PR or PR of another workspace -> NotFoundError, facade untouched', async () => {
    const { service, calls } = setup();
    await expect(service.get(OTHER_WS, 'pr1')).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.get(WS, 'nope')).rejects.toBeInstanceOf(NotFoundError);
    expect(calls).toHaveLength(0);
  });

  it('PR without stored files -> no_pr_files, facade is not called', async () => {
    const { service, calls } = setup({ files: [] });
    const view = await service.get(WS, 'pr1');
    expect(view.reason).toBe('no_pr_files');
    expect(view.degraded).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it('happy path: one facade call with the PR repo and files; result = buildBlastView', async () => {
    const { service, calls } = setup({ files: ['src/lib.ts', 'src/b.ts'] });
    const view = await service.get(WS, 'pr1');
    expect(calls).toEqual([{ repoId: 'repo1', files: ['src/lib.ts', 'src/b.ts'] }]);
    expect(view).toEqual(buildBlastView(SOURCE, { indexedSha: 'sha1' }));
  });

  it('indexedSha: set for full and partial, null for fallback and for an empty sha', async () => {
    expect((await setup().service.get(WS, 'pr1')).indexedSha).toBe('sha1');
    const partial = setup({ source: { ...SOURCE, degraded: true, reason: 'index_partial' } });
    expect((await partial.service.get(WS, 'pr1')).indexedSha).toBe('sha1');
    const fallback = setup({ source: { ...SOURCE, degraded: true, reason: 'no_data' } });
    expect((await fallback.service.get(WS, 'pr1')).indexedSha).toBeNull();
    expect((await setup({ sha: '' }).service.get(WS, 'pr1')).indexedSha).toBeNull();
  });

  it('logs one line with the source, without symbol names or file contents', async () => {
    const full = setup();
    await full.service.get(WS, 'pr1');
    expect(full.logs).toHaveLength(1);
    expect(full.logs[0]!.obj.source).toBe('stored-index');
    expect(JSON.stringify(full.logs[0])).not.toContain('src/x.ts');

    const fallback = setup({ source: { ...SOURCE, degraded: true, reason: 'no_data' } });
    await fallback.service.get(WS, 'pr1');
    expect(fallback.logs[0]!.obj.source).toBe('fallback');
  });
});
