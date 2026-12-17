/**
 * The JobRunner aborts `ctx.signal` when an attempt times out. These tests pin
 * that the clone and index handlers actually LISTEN to it:
 *   - the clone handler hands the signal to `GitClient.clone`,
 *   - `SimpleGitClient.clone` refuses an aborted signal and kills a running git,
 *   - the indexer stops between files and writes nothing once aborted.
 *
 * Hermetic: fake containers, a temp directory, and (for the one real-git case)
 * a loopback server that never answers.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { createServer, type Server } from 'node:net';
import { mkdtemp, mkdir, writeFile, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Container } from '../src/container.js';
import type { JobContext, JobHandler } from '../src/platform/jobs.js';
import type { CodeParser } from '../src/platform/ports.js';
import { RepoService } from '../src/modules/repos/service.js';
import { CLONE_JOB_KIND } from '../src/modules/repos/constants.js';
import { RepoIntelService } from '../src/modules/repo-intel/service.js';
import { INDEX_JOB_KIND } from '../src/modules/_shared/job-kinds.js';
import { INDEXER_VERSION } from '../src/modules/repo-intel/constants.js';
import { runFullIndex } from '../src/modules/repo-intel/pipeline/full.js';
import { runIncremental } from '../src/modules/repo-intel/pipeline/incremental.js';
import type { RepoIntelRepository } from '../src/modules/repo-intel/repository.js';
import { SimpleGitClient } from '../src/adapters/git/simple-git.js';

const tmpDirs: string[] = [];
async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'dd-abort-'));
  tmpDirs.push(dir);
  return dir;
}
afterEach(async () => {
  // Retries: on Windows a just-killed git may hold its working directory briefly.
  for (const dir of tmpDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  }
});

/** Captures handlers registered on `container.jobs`. */
function fakeJobs() {
  const handlers = new Map<string, JobHandler>();
  return {
    handlers,
    jobs: {
      register: (kind: string, handler: JobHandler) => handlers.set(kind, handler),
      enqueue: async () => ({ id: 'job-2', done: Promise.resolve() }),
    },
  };
}

const ctx = (signal: AbortSignal): JobContext => ({ jobId: 'job-1', signal });

describe('clone job → abort signal', () => {
  it('passes the job signal to GitClient.clone', async () => {
    const { jobs, handlers } = fakeJobs();
    const cloneCalls: Array<{ opts: unknown }> = [];
    const container = {
      db: {},
      jobs,
      git: {
        clone: async (_repo: unknown, _url: string, opts: unknown) => {
          cloneCalls.push({ opts });
          return { path: '/clones/acme/app' };
        },
      },
    } as unknown as Container;
    const service = new RepoService(container);
    (service as unknown as { repo: unknown }).repo = {
      updateClonePath: async () => {},
      workspaceIdFor: async () => null,
    };
    service.registerCloneJobHandler();

    const controller = new AbortController();
    await handlers.get(CLONE_JOB_KIND)!(
      { repoId: 'r1', owner: 'acme', name: 'app', url: 'ignored' },
      ctx(controller.signal),
    );

    expect(cloneCalls).toHaveLength(1);
    expect((cloneCalls[0]!.opts as { signal?: AbortSignal }).signal).toBe(controller.signal);
  });
});

describe('SimpleGitClient.clone → abort signal', () => {
  it('rejects without touching the disk when the signal is already aborted', async () => {
    const root = await tempDir();
    const git = new SimpleGitClient(root);
    const controller = new AbortController();
    controller.abort(new Error('job timed out'));

    await expect(
      git.clone({ owner: 'acme', name: 'app' }, 'https://github.com/acme/app.git', {
        signal: controller.signal,
      }),
    ).rejects.toThrow('job timed out');
    expect(await readdir(root)).toEqual([]);
  });

  it('kills a clone that is in flight when the signal aborts', async () => {
    // A server that accepts the connection and never answers: git hangs on it
    // until it is killed.
    const sockets = new Set<import('node:net').Socket>();
    const server: Server = createServer((socket) => {
      sockets.add(socket);
      socket.on('error', () => undefined);
      socket.on('close', () => sockets.delete(socket));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as import('node:net').AddressInfo;

    try {
      const root = await tempDir();
      const git = new SimpleGitClient(root);
      const controller = new AbortController();
      const startedAt = Date.now();
      const clone = git.clone({ owner: 'acme', name: 'app' }, `http://127.0.0.1:${port}/acme/app.git`, {
        signal: controller.signal,
      });
      setTimeout(() => controller.abort(new Error('job timed out')), 500);

      await expect(clone).rejects.toThrow();
      // Without the signal the clone would sit on the silent server far longer.
      expect(Date.now() - startedAt).toBeLessThan(8000);
    } finally {
      for (const s of sockets) s.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }, 15_000);
});

// ---------------------------------------------------------------------------
// Indexer
// ---------------------------------------------------------------------------

/** A parser that aborts the controller the first time it is asked to parse. */
function abortingParser(controller: AbortController) {
  const parsed: string[] = [];
  const parser: CodeParser = {
    supports: () => true,
    parseSymbols: (file) => {
      parsed.push(file);
      controller.abort(new Error('job timed out'));
      return [];
    },
    parseReferences: () => [],
    parseImports: () => [],
    parseInvocationHeads: () => [],
    parseModule: () => ({ imports: [], exports: [], calls: [] }),
  };
  return { parser, parsed };
}

/** Repository stub that records every write. */
function recordingRepo(clonePath: string, state: unknown = null) {
  const writes: string[] = [];
  const write = (name: string) => async () => {
    writes.push(name);
  };
  const repo = {
    getRepoBasics: async () => ({ id: 'r1', owner: 'acme', name: 'app', defaultBranch: 'main', clonePath }),
    tryGetIndexState: async () => state,
    getRepoMapCandidates: async () => [],
    deleteAllForRepo: write('deleteAllForRepo'),
    deleteForFiles: write('deleteForFiles'),
    insertSymbols: write('insertSymbols'),
    insertReferences: write('insertReferences'),
    upsertIndexState: write('upsertIndexState'),
    touchIndexState: write('touchIndexState'),
    advanceSha: write('advanceSha'),
    replaceEdges: write('replaceEdges'),
    replaceFileRank: write('replaceFileRank'),
    replaceFileFacts: write('replaceFileFacts'),
    patchFileFacts: write('patchFileFacts'),
    resolveReferences: write('resolveReferences'),
    deleteRepoMapCache: write('deleteRepoMapCache'),
    putRepoMapCache: write('putRepoMapCache'),
  };
  return { repo: repo as unknown as RepoIntelRepository, writes };
}

function indexContainer(parser: CodeParser, changed: string[] = []): Container {
  return {
    git: { currentHead: async () => 'sha-2', diffNameOnly: async () => changed },
    depgraph: { buildEdges: async () => [] },
    tokenizer: { count: (text: string) => Math.ceil(text.length / 4) },
    codeParser: parser,
  } as unknown as Container;
}

async function cloneWithFiles(count: number): Promise<{ root: string; files: string[] }> {
  const root = await tempDir();
  const files: string[] = [];
  for (let i = 0; i < count; i++) {
    const rel = `src/f${String(i).padStart(3, '0')}.ts`;
    files.push(rel);
    await mkdir(dirname(join(root, rel)), { recursive: true });
    await writeFile(join(root, rel), `export function f${i}() { return ${i}; }\n`);
  }
  return { root, files };
}

describe('indexer → abort signal', () => {
  it('full index: stops parsing and writes nothing once the signal aborts', async () => {
    const { root, files } = await cloneWithFiles(60);
    const controller = new AbortController();
    const { parser, parsed } = abortingParser(controller);
    const { repo, writes } = recordingRepo(root);

    await expect(
      runFullIndex(indexContainer(parser), repo, { repoId: 'r1' }, { signal: controller.signal }),
    ).rejects.toThrow('job timed out');

    expect(parsed.length).toBeGreaterThan(0);
    expect(parsed.length).toBeLessThan(files.length);
    // The previous index must survive an aborted run.
    expect(writes).toEqual([]);
  });

  it('incremental index: stops between files and writes nothing once the signal aborts', async () => {
    const { root, files } = await cloneWithFiles(5);
    const controller = new AbortController();
    const { parser, parsed } = abortingParser(controller);
    const state = {
      repoId: 'r1',
      status: 'full',
      filesIndexed: 5,
      filesSkipped: 0,
      durationMs: 1,
      lastIndexedSha: 'sha-1',
      indexerVersion: INDEXER_VERSION,
      updatedAt: new Date(),
    };
    const { repo, writes } = recordingRepo(root, state);

    await expect(
      runIncremental(indexContainer(parser, files), repo, { repoId: 'r1' }, { signal: controller.signal }),
    ).rejects.toThrow('job timed out');

    expect(parsed).toEqual([files[0]]);
    expect(writes).toEqual([]);
  });

  it('the registered index handler hands the job signal to the indexer', async () => {
    const { jobs, handlers } = fakeJobs();
    const { root } = await cloneWithFiles(3);
    const controller = new AbortController();
    const { parser, parsed } = abortingParser(controller);
    const container = { ...indexContainer(parser), db: {}, jobs } as unknown as Container;
    const service = new RepoIntelService(container);
    const { repo, writes } = recordingRepo(root);
    (service as unknown as { repo: RepoIntelRepository }).repo = repo;
    service.registerIndexJobHandlers();

    controller.abort(new Error('job timed out'));
    await expect(handlers.get(INDEX_JOB_KIND)!({ repoId: 'r1' }, ctx(controller.signal))).rejects.toThrow(
      'job timed out',
    );
    expect(parsed).toEqual([]);
    expect(writes).toEqual([]);
  });
});
