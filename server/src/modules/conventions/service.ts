/**
 * Conventions — use cases: scan a repo for convention candidates (one LLM
 * call), list them, accept / reject / edit one. Returns domain types.
 */
import { FEATURE_MODELS } from '@devdigest/shared';
import { readContainedFile } from '../../platform/contained-read.js';
import { AppError, NotFoundError, ValidationError } from '../../platform/errors.js';
import {
  buildExtractionMessages,
  CONFIG_FILES,
  CONVENTION_LIMITS,
  ConventionExtraction,
  decisionPatch,
  EXTRACTION_SCHEMA_NAME,
  SAMPLE_FILE_COUNT,
  verifyCandidates,
  type ConventionRecord,
  type Decision,
  type SourceFile,
} from './domain.js';
import type { ConventionsDeps, Log } from './ports.js';

export interface ConventionListResult {
  candidates: ConventionRecord[];
  lastScanAt: Date | null;
  /** Set by `extract` only: candidates the model returned vs. rows stored by this scan,
   *  and how many files (samples + configs) the model saw. */
  scan?: { proposed: number; kept: number; files: number };
}

async function readAll(clonePath: string, paths: readonly string[]): Promise<SourceFile[]> {
  const files = await Promise.all(
    paths.map(async (path) => ({ path, content: await readContainedFile(clonePath, path) })),
  );
  return files.filter((f): f is SourceFile => f.content !== null);
}

function toResult(rows: ConventionRecord[]): ConventionListResult {
  const lastScanAt = rows.reduce<Date | null>((max, r) => (max === null || r.createdAt > max ? r.createdAt : max), null);
  return { candidates: rows, lastScanAt };
}

export class ConventionsService {
  constructor(
    private deps: ConventionsDeps,
    private log?: Log,
  ) {}

  private async requireRepo(workspaceId: string, repoId: string) {
    const repo = await this.deps.conventions.getRepo(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repo not found');
    return repo;
  }

  async list(workspaceId: string, repoId: string): Promise<ConventionListResult> {
    await this.requireRepo(workspaceId, repoId);
    return toResult(await this.deps.conventions.list(workspaceId, repoId));
  }

  async extract(workspaceId: string, repoId: string): Promise<ConventionListResult> {
    const repo = await this.requireRepo(workspaceId, repoId);
    if (!repo.clonePath) throw new AppError('repo_not_cloned', 'The repository is not cloned yet', 409);

    const paths = await this.deps.repoIntel.getConventionSamples(repoId, SAMPLE_FILE_COUNT);
    const samples = await readAll(repo.clonePath, paths);
    if (samples.length === 0) {
      throw new AppError('repo_not_indexed', 'Index the repository before scanning for conventions', 409);
    }
    const configs = await readAll(repo.clonePath, CONFIG_FILES);

    const def = FEATURE_MODELS.find((f) => f.id === 'conventions');
    const choice =
      (await this.deps.conventions.getModelChoice(workspaceId)) ??
      (def ? { provider: def.defaultProvider, model: def.defaultModel } : undefined);
    if (!choice) throw new AppError('extraction_failed', 'The model call failed: no model configured', 502);

    let candidates;
    try {
      const provider = await this.deps.llm(choice.provider);
      const { data } = await provider.completeStructured({
        model: choice.model,
        schema: ConventionExtraction,
        schemaName: EXTRACTION_SCHEMA_NAME,
        messages: buildExtractionMessages(samples, configs),
        temperature: 0,
        timeoutMs: CONVENTION_LIMITS.requestTimeoutMs,
        maxRetries: CONVENTION_LIMITS.requestMaxRetries,
      });
      candidates = data.candidates;
    } catch (err) {
      this.log?.error(err, 'conventions extraction: model call failed');
      const msg = err instanceof Error ? err.message : String(err);
      throw new AppError('extraction_failed', `The model call failed: ${msg}`, 502);
    }

    const existing = await this.deps.conventions.list(workspaceId, repoId);
    const decided = existing.filter((r) => r.accepted || r.rejected).map((r) => r.rule);
    const rows = verifyCandidates(candidates, [...samples, ...configs], decided);
    await this.deps.conventions.replacePending(workspaceId, repoId, rows);
    return {
      ...toResult(await this.deps.conventions.list(workspaceId, repoId)),
      scan: { proposed: candidates.length, kept: rows.length, files: samples.length + configs.length },
    };
  }

  async update(
    workspaceId: string,
    id: string,
    input: { rule?: string; decision?: Decision },
  ): Promise<ConventionRecord> {
    const current = await this.deps.conventions.get(workspaceId, id);
    if (!current) throw new NotFoundError('Convention not found');
    if (input.rule === undefined && input.decision === undefined) return current;

    const patch: { rule?: string; accepted?: boolean; rejected?: boolean } = {};
    if (input.rule !== undefined) {
      const rule = input.rule.trim();
      if (rule === '') throw new ValidationError('Rule must not be empty');
      patch.rule = rule;
    }
    if (input.decision !== undefined) Object.assign(patch, decisionPatch(input.decision));

    const updated = await this.deps.conventions.update(workspaceId, id, patch);
    if (!updated) throw new NotFoundError('Convention not found');
    return updated;
  }
}
