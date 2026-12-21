import { randomUUID } from 'node:crypto';
import { EVAL_LIMITS, type EvalExpectationInput, type UnifiedDiff } from '@devdigest/shared';
import { AppError, NotFoundError } from '../../platform/errors.js';
import { parseUnifiedDiff } from '../../platform/diff-parser.js';
import type { CaseRecord, CaseView, Expectation, Owner, PrMeta } from './domain/types.js';
import { NameTakenError } from './domain/errors.js';
import { caseFingerprint } from './domain/compare.js';
import { lastResultOf } from './domain/last-result.js';
import { diffFromPatches } from './domain/prompt.js';
import { validateCaseContent } from './domain/validate.js';
import type { CaseContentPatch, EvalDeps, FindingForDraft, Log } from './ports.js';

export interface CaseInput {
  name: string;
  inputDiff: string;
  prMeta: PrMeta;
  expectations: EvalExpectationInput[];
}

export interface CaseDraft {
  findingId: string;
  agent: { id: string; name: string };
  repo: string;
  prNumber: number;
  prTitle: string;
  prDescription: string | null;
  inputDiff: string;
  expectation: EvalExpectationInput;
  existingCases: CaseView[];
}

const nameTaken = () => new AppError('name_taken', 'A case with this name already exists', 409);

/** The repository reports a unique-name clash as a domain error; the HTTP error is made here. */
const mapNameTaken = (err: unknown): never => {
  throw err instanceof NameTakenError ? nameTaken() : err;
};

const SEVERITIES =['CRITICAL', 'WARNING', 'SUGGESTION'] as const;
const CATEGORIES = ['bug', 'security', 'perf', 'style', 'test'] as const;

const withIds = (list: EvalExpectationInput[]): Expectation[] =>
  list.map((e) => ({ ...e, id: e.id ?? randomUUID() }));

/** Cases of an agent or a skill, their dataset version and the draft from a decided finding. */
export class EvalCasesService {
  constructor(
    private deps: EvalDeps,
    private log: Log,
  ) {}

  private get repo() {
    return this.deps.evalRepo;
  }

  private async requireOwner(workspaceId: string, owner: Owner): Promise<void> {
    if (!(await this.repo.ownerExists(workspaceId, owner))) throw new NotFoundError(`${owner.kind} not found`);
  }

  private async views(cases: CaseRecord[]): Promise<CaseView[]> {
    const results = await this.repo.lastResults(cases.map((c) => c.id));
    return cases.map((c) => ({
      case: c,
      lastResult: lastResultOf(c, results.get(c.id) ?? []),
      sourceAvailable: c.source.kind === 'manual' ? true : c.source.findingId !== null,
    }));
  }

  private async viewOf(c: CaseRecord): Promise<CaseView> {
    return (await this.views([c]))[0]!;
  }

  private validate(inputDiff: string, expectations: Expectation[]): void {
    const checked = validateCaseContent(parseUnifiedDiff(inputDiff), expectations);
    if (checked.ok) return;
    const messages = {
      invalid_diff: 'The text is not a unified diff with at least one file',
      expectation_out_of_diff: 'An expectation points outside the changed lines of the diff',
      conflicting_expectations: 'A must_find and a must_not_flag expectation overlap in one file',
    } as const;
    throw new AppError(checked.code, messages[checked.code], 422, { index: checked.index });
  }

  private async requireNameFree(workspaceId: string, owner: Owner, name: string, exceptId?: string) {
    const lower = name.toLowerCase();
    const taken = (await this.repo.listCases(workspaceId, owner)).some(
      (c) => c.id !== exceptId && c.name.toLowerCase() === lower,
    );
    if (taken) throw nameTaken();
  }

  async list(workspaceId: string, owner: Owner): Promise<{ cases: CaseView[]; datasetVersion: number }> {
    await this.requireOwner(workspaceId, owner);
    const cases = await this.repo.listCases(workspaceId, owner);
    return { cases: await this.views(cases), datasetVersion: await this.repo.datasetVersion(owner) };
  }

  async get(workspaceId: string, id: string): Promise<CaseView> {
    const c = await this.repo.getCase(workspaceId, id);
    if (!c) throw new NotFoundError('Case not found');
    return this.viewOf(c);
  }

  async create(
    workspaceId: string,
    owner: Owner,
    input: CaseInput & { sourceFindingId?: string },
  ): Promise<CaseView> {
    await this.requireOwner(workspaceId, owner);
    const expectations = withIds(input.expectations);
    this.validate(input.inputDiff, expectations);
    await this.requireNameFree(workspaceId, owner, input.name);

    let source = { kind: 'manual' as 'finding' | 'manual', findingId: null as string | null, repo: null as string | null, prNumber: null as number | null };
    if (input.sourceFindingId) {
      const finding = await this.repo.getFindingForDraft(workspaceId, input.sourceFindingId);
      if (!finding) throw new NotFoundError('Finding not found');
      if (!finding.accepted && !finding.dismissed) {
        throw new AppError('finding_not_decided', 'Accept or dismiss the finding first', 409);
      }
      source = {
        kind: 'finding',
        findingId: finding.id,
        repo: `${finding.repo.owner}/${finding.repo.name}`,
        prNumber: finding.pr.number,
      };
    }

    const created = await this.repo
      .transaction(async (repo) => {
        const row = await repo.createCase({
          workspaceId,
          owner,
          name: input.name,
          inputDiff: input.inputDiff,
          prMeta: input.prMeta,
          expectations,
          source,
        });
        await repo.bumpDatasetVersion(owner);
        return row;
      })
      .catch(mapNameTaken);
    this.log.info({ caseId: created.id, ownerKind: owner.kind, ownerId: owner.id }, 'eval: case created');
    return this.viewOf(created);
  }

  async update(workspaceId: string, id: string, input: CaseInput): Promise<CaseView> {
    const current = await this.repo.getCase(workspaceId, id);
    if (!current) throw new NotFoundError('Case not found');
    const expectations = withIds(input.expectations);
    this.validate(input.inputDiff, expectations);
    await this.requireNameFree(workspaceId, current.owner, input.name, id);

    const same =
      current.name === input.name &&
      caseFingerprint({ input_diff: current.inputDiff, pr_meta: current.prMeta, expectations: current.expectations }) ===
        caseFingerprint({ input_diff: input.inputDiff, pr_meta: input.prMeta, expectations });
    if (same) return this.viewOf(current);

    const updated = await this.writeContent(workspaceId, id, {
      name: input.name,
      inputDiff: input.inputDiff,
      prMeta: input.prMeta,
      expectations,
    });
    if (!updated) throw new NotFoundError('Case not found');
    this.log.info({ caseId: id, revision: updated.revision }, 'eval: case updated');
    return this.viewOf(updated);
  }

  /** Add one expectation; the stored diff is never changed. */
  async appendExpectation(workspaceId: string, id: string, input: EvalExpectationInput): Promise<CaseView> {
    const current = await this.repo.getCase(workspaceId, id);
    if (!current) throw new NotFoundError('Case not found');
    if (input.source_finding_id && current.expectations.some((e) => e.source_finding_id === input.source_finding_id)) {
      throw new AppError('duplicate_expectation', 'This finding is already an expectation of the case', 409);
    }
    if (current.expectations.length >= EVAL_LIMITS.maxExpectations) {
      throw new AppError('validation_error', `A case holds at most ${EVAL_LIMITS.maxExpectations} expectations`, 422);
    }
    const expectations = [...current.expectations, ...withIds([input])];
    this.validate(current.inputDiff, expectations);
    const updated = await this.writeContent(workspaceId, id, {
      name: current.name,
      inputDiff: current.inputDiff,
      prMeta: current.prMeta,
      expectations,
    });
    if (!updated) throw new NotFoundError('Case not found');
    return this.viewOf(updated);
  }

  /** Write the new content of a case and bump its owner's dataset version, atomically; no bump when the case is gone. */
  private writeContent(workspaceId: string, id: string, patch: CaseContentPatch): Promise<CaseRecord | undefined> {
    return this.repo
      .transaction(async (repo) => {
        const row = await repo.updateCase(workspaceId, id, patch);
        if (row) await repo.bumpDatasetVersion(row.owner);
        return row;
      })
      .catch(mapNameTaken);
  }

  async remove(workspaceId: string, id: string): Promise<void> {
    const removed = await this.repo.transaction(async (repo) => {
      const row = await repo.deleteCase(workspaceId, id);
      if (row) await repo.bumpDatasetVersion(row.owner);
      return row;
    });
    if (!removed) throw new NotFoundError('Case not found');
    this.log.info({ caseId: id }, 'eval: case deleted');
  }

  /** Prefilled data for "add to eval" from a decided finding. Stores nothing. */
  async draft(workspaceId: string, findingId: string): Promise<CaseDraft> {
    const finding = await this.repo.getFindingForDraft(workspaceId, findingId);
    if (!finding) throw new NotFoundError('Finding not found');
    if (!finding.accepted && !finding.dismissed) {
      throw new AppError('finding_not_decided', 'Accept or dismiss the finding first', 409);
    }
    const agent = finding.reviewAgentId
      ? await this.repo.getAgentName(workspaceId, finding.reviewAgentId)
      : undefined;
    if (!agent) throw new AppError('agent_missing', 'The agent of this review no longer exists', 409);

    const inputDiff = await this.diffOf(finding);
    const repoName = `${finding.repo.owner}/${finding.repo.name}`;
    const existing = (await this.repo.listCases(workspaceId, { kind: 'agent', id: agent.id })).filter(
      (c) => c.source.repo === repoName && c.source.prNumber === finding.pr.number,
    );
    return {
      findingId: finding.id,
      agent,
      repo: repoName,
      prNumber: finding.pr.number,
      prTitle: finding.pr.title,
      prDescription: finding.pr.body,
      inputDiff,
      expectation: expectationOf(finding),
      existingCases: await this.views(existing),
    };
  }

  private async diffOf(finding: FindingForDraft): Promise<string> {
    let live: UnifiedDiff | undefined;
    try {
      live = await this.deps.git.diff(finding.repo, finding.pr.base, finding.pr.headSha);
    } catch {
      live = undefined;
    }
    if (live && live.files.length > 0) return live.raw;
    const raw = diffFromPatches(await this.repo.prPatches(finding.pr.id));
    if (parseUnifiedDiff(raw).files.length === 0) {
      throw new AppError(
        'no_diff',
        'This PR has no diff to build a case from. Open the PR page so its files load, then try again.',
        422,
      );
    }
    return raw;
  }
}

function expectationOf(f: FindingForDraft): EvalExpectationInput {
  const severity = SEVERITIES.find((s) => s === f.severity);
  const category = CATEGORIES.find((c) => c === f.category);
  return {
    kind: f.accepted ? 'must_find' : 'must_not_flag',
    file: f.file,
    start_line: f.startLine,
    end_line: Math.max(f.endLine, f.startLine),
    ...(severity ? { severity } : {}),
    ...(category ? { category } : {}),
    title: f.title,
    source_finding_id: f.id,
  };
}
