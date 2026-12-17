import { NotFoundError, ValidationError } from '../../platform/errors.js';
import {
  DOCUMENT_ROOTS,
  MAX_DOCUMENT_BYTES,
  countAgents,
  isDocumentPath,
  mergePaths,
  refusedPath,
  runSummary,
  toCatalogue,
  type CatalogueEntry,
  type SkipReason,
} from './domain.js';
import type { Log, ProjectContextDeps, RunDocumentResolver, RunDocuments, SetOwner } from './ports.js';

/** The repository's documents as of its last sync. `not_cloned`: nothing can be read. */
export interface DocumentCatalogue {
  status: 'ready' | 'not_cloned';
  commit: string | null;
  entries: CatalogueEntry[];
}

export interface DocumentListing {
  status: 'ready' | 'not_cloned';
  commit: string | null;
  documents: { path: string; source: CatalogueEntry['source']; state: CatalogueEntry['state']; tokens: number | null; usedBy: number }[];
  tokensTotal: number;
}

export interface DocumentDetail {
  path: string;
  source: CatalogueEntry['source'];
  state: CatalogueEntry['state'];
  tokens: number | null;
  usedBy: number;
  content: string | null;
}

export interface AttachedView {
  path: string;
  state: 'ok' | 'missing' | 'too_large' | 'unreadable';
  tokens: number | null;
}

export interface InheritedView extends AttachedView {
  skills: string[];
}

export interface ContextSetView {
  attached: AttachedView[];
  /** Agents only. */
  inherited?: InheritedView[];
  tokensTotal: number;
}

const NOT_CLONED: DocumentCatalogue = { status: 'not_cloned', commit: null, entries: [] };

/**
 * Project context use cases: the document catalogue of a repository (read from the git objects
 * of the clone, never from GitHub), the attached sets of agents and skills, and the documents of
 * a review run. Document text never reaches a log or an error.
 */
export class ProjectContextService implements RunDocumentResolver {
  constructor(
    private deps: ProjectContextDeps,
    private log?: Log,
  ) {}

  /** One read of the clone. Rejects when git fails. */
  private async readCatalogue(clonePath: string | null): Promise<DocumentCatalogue> {
    if (!clonePath) return NOT_CLONED;
    const res = await this.deps.committedFiles.readCommitted(clonePath, {
      roots: DOCUMENT_ROOTS,
      accept: isDocumentPath,
      maxBytes: MAX_DOCUMENT_BYTES,
    });
    if (!res) return NOT_CLONED;
    return { status: 'ready', commit: res.commit, entries: toCatalogue(res.files) };
  }

  private async requireRepo(workspaceId: string, repoId: string) {
    const repo = await this.deps.projectContextRepo.getRepo(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repository not found');
    return repo;
  }

  private async usedBy(workspaceId: string, repoId: string): Promise<Map<string, number>> {
    return countAgents(await this.deps.projectContextRepo.usage(workspaceId, repoId));
  }

  async list(workspaceId: string, repoId: string): Promise<DocumentListing> {
    const repo = await this.requireRepo(workspaceId, repoId);
    const catalogue = await this.readCatalogue(repo.clonePath);
    const counts = await this.usedBy(workspaceId, repoId);
    const documents = catalogue.entries.map((e) => ({
      path: e.path,
      source: e.source,
      state: e.state,
      tokens: e.tokens,
      usedBy: counts.get(e.path) ?? 0,
    }));
    return {
      status: catalogue.status,
      commit: catalogue.commit,
      documents,
      tokensTotal: documents.reduce((n, d) => n + (d.tokens ?? 0), 0),
    };
  }

  /** The text of a path of the server's own list; any other path is `not_found`. */
  async document(workspaceId: string, repoId: string, path: string): Promise<DocumentDetail> {
    const repo = await this.requireRepo(workspaceId, repoId);
    const catalogue = await this.readCatalogue(repo.clonePath);
    const entry = catalogue.entries.find((e) => e.path === path);
    if (!entry) throw new NotFoundError('Document not found');
    const counts = await this.usedBy(workspaceId, repoId);
    return {
      path: entry.path,
      source: entry.source,
      state: entry.state,
      tokens: entry.tokens,
      usedBy: counts.get(entry.path) ?? 0,
      content: entry.state === 'ok' ? entry.content : null,
    };
  }

  async getSet(workspaceId: string, owner: SetOwner, repoId: string): Promise<ContextSetView> {
    const repo = await this.requireRepo(workspaceId, repoId);
    await this.requireOwner(workspaceId, owner);
    return this.view(owner, repoId, await this.readCatalogue(repo.clonePath));
  }

  /**
   * Replaces the whole attached set. A path that is already in the set may stay although it is
   * gone; a path that is added must be an `ok` document of the current list, else 422.
   */
  async putSet(workspaceId: string, owner: SetOwner, repoId: string, paths: string[]): Promise<ContextSetView> {
    const repo = await this.requireRepo(workspaceId, repoId);
    await this.requireOwner(workspaceId, owner);
    const catalogue = await this.readCatalogue(repo.clonePath);
    await this.deps.projectContextRepo.replacePaths(owner, repoId, paths, (current) => {
      const refused = refusedPath(current, paths, catalogue.entries);
      if (refused !== null) throw new ValidationError(`Document cannot be attached: ${refused}`, { path: refused });
    });
    return this.view(owner, repoId, catalogue);
  }

  private async requireOwner(workspaceId: string, owner: SetOwner): Promise<void> {
    if (!(await this.deps.projectContextRepo.ownerExists(workspaceId, owner))) {
      throw new NotFoundError(owner.kind === 'agent' ? 'Agent not found' : 'Skill not found');
    }
  }

  private async view(owner: SetOwner, repoId: string, catalogue: DocumentCatalogue): Promise<ContextSetView> {
    const repo = this.deps.projectContextRepo;
    const byPath = new Map(catalogue.entries.map((e) => [e.path, e]));
    const attachedOf = (path: string): AttachedView => {
      const e = byPath.get(path);
      return e ? { path, state: e.state, tokens: e.tokens } : { path, state: 'missing', tokens: null };
    };
    const own = (await repo.pathsOf(owner.kind, [owner.id], repoId)).get(owner.id) ?? [];
    const attached = own.map(attachedOf);
    if (owner.kind === 'skill') {
      return { attached, tokensTotal: sumReadable(attached) };
    }
    const skills = await repo.activeSkills(owner.id);
    const skillPaths = await repo.pathsOf('skill', skills.map((s) => s.id), repoId);
    const ownSet = new Set(own);
    const namesOf = new Map<string, string[]>();
    for (const s of skills) {
      for (const path of skillPaths.get(s.id) ?? []) {
        if (ownSet.has(path)) continue;
        const names = namesOf.get(path);
        if (names) names.push(s.name);
        else namesOf.set(path, [s.name]);
      }
    }
    const inherited = [...namesOf].map(([path, names]) => ({ ...attachedOf(path), skills: names }));
    const merged = mergePaths(own, skills.map((s) => skillPaths.get(s.id) ?? []));
    return { attached, inherited, tokensTotal: sumReadable(merged.map(attachedOf)) };
  }

  async forRun(input: { workspaceId: string; repoId: string; agentId: string; skillIds: string[] }): Promise<RunDocuments> {
    const repo = this.deps.projectContextRepo;
    const own = (await repo.pathsOf('agent', [input.agentId], input.repoId)).get(input.agentId) ?? [];
    const skillPaths = await repo.pathsOf('skill', input.skillIds, input.repoId);
    const wanted = mergePaths(own, input.skillIds.map((id) => skillPaths.get(id) ?? []));
    if (wanted.length === 0) return { documents: [], skipped: [], summary: runSummary([], []) };

    const skipAll = (reason: SkipReason): RunDocuments => {
      const skipped = wanted.map((path) => ({ path, reason }));
      return { documents: [], skipped, summary: runSummary([], skipped) };
    };

    let catalogue: DocumentCatalogue;
    try {
      const row = await repo.getRepo(input.workspaceId, input.repoId);
      catalogue = await this.readCatalogue(row?.clonePath ?? null);
    } catch {
      // A broken clone must not stop a review: the run goes on without the documents.
      this.log?.info({ repoId: input.repoId, documents: wanted.length }, 'project context could not be read');
      return skipAll('unreadable');
    }
    if (catalogue.status === 'not_cloned') return skipAll('repository not cloned');

    const byPath = new Map(catalogue.entries.map((e) => [e.path, e]));
    const documents: RunDocuments['documents'] = [];
    const skipped: RunDocuments['skipped'] = [];
    for (const path of wanted) {
      const e = byPath.get(path);
      if (!e) skipped.push({ path, reason: 'missing' });
      else if (e.state === 'too_large') skipped.push({ path, reason: 'too large' });
      else if (e.state !== 'ok' || e.content === null) skipped.push({ path, reason: 'unreadable' });
      else if (e.content.length === 0) skipped.push({ path, reason: 'empty' });
      else documents.push({ path, text: e.content, tokens: e.tokens ?? 0 });
    }
    return { documents, skipped, summary: runSummary(documents, skipped) };
  }
}

function sumReadable(items: readonly AttachedView[]): number {
  return items.reduce((n, a) => n + (a.state === 'ok' ? (a.tokens ?? 0) : 0), 0);
}
