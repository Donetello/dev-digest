/**
 * blast use case: the blast-radius map of one PR, read from the stored
 * repo-intel index. Never calls a model and never writes.
 */
import { NotFoundError } from '../../platform/errors.js';
import { buildBlastView, emptyBlastView, readsStoredIndex, type BlastView } from './domain.js';
import type { BlastDeps, Log } from './ports.js';

const NO_LOG: Log = { info: () => {} };

export class BlastService {
  constructor(
    private deps: BlastDeps,
    private log: Log = NO_LOG,
  ) {}

  /** NotFoundError when the PR is not in the workspace. */
  async get(workspaceId: string, prId: string): Promise<BlastView> {
    const pull = await this.deps.blast.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');

    const files = await this.deps.blast.listChangedFiles(pull.id);
    if (files.length === 0) {
      this.log.info(
        { prId, repoId: pull.repoId, files: 0, reason: 'no_pr_files' },
        'blast radius: PR files are not stored yet',
      );
      return emptyBlastView('no_pr_files');
    }

    const startedAt = Date.now();
    const [source, state] = await Promise.all([
      this.deps.repoIntel.getBlastRadius(pull.repoId, files),
      this.deps.repoIntel.getIndexState(pull.repoId),
    ]);
    const stored = readsStoredIndex(source);
    const view = buildBlastView(source, {
      indexedSha: stored && state.lastIndexedSha ? state.lastIndexedSha : null,
    });

    this.log.info(
      {
        prId,
        repoId: pull.repoId,
        files: files.length,
        source: stored ? 'stored-index' : 'fallback',
        degraded: view.degraded,
        reason: view.reason,
        symbols: view.stats.symbols,
        callers: view.stats.callers,
        durationMs: Date.now() - startedAt,
      },
      stored
        ? 'blast radius: read from the stored repo-intel index (no reparse)'
        : 'blast radius: no usable index, best-effort fallback',
    );
    return view;
  }
}
