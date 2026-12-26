/**
 * Pulls the results of CI runs with DevDigest's own GitHub token: there is no
 * inbound endpoint. Everything in an artifact is untrusted until `verify.ts`
 * has compared it with what GitHub says about the run.
 */
import { createHash } from 'node:crypto';
import {
  CI_ARTIFACT_NAME,
  CI_WORKFLOW_PATH,
  type CiAgentResult,
  type CiResultArtifact,
  type CiRunTrace,
  type RepoRef,
} from '@devdigest/shared';
import { AppError } from '../../platform/errors.js';
import { listZipEntries, readZipEntry, ZipError } from '../../platform/zip-reader.js';
import type { CiGitHub, CiWorkflowRun } from '../../platform/ports.js';
import type { Installation, NewCiRun } from './domain/types.js';
import {
  checkDigest,
  checkEvent,
  checkHeadSha,
  checkPullNumber,
  checkRepository,
  checkRunIdentity,
  checkSize,
  checkWorkflowPath,
  MAX_ARTIFACT_BYTES,
  parseArtifact,
} from './domain/verify.js';
import type { CiDeps } from './ports.js';

const RUNS_PER_REPO = 100; // one page of the GitHub API
const RESULT_FILE = `${CI_ARTIFACT_NAME}.json`;
const WORKFLOW_FILE = CI_WORKFLOW_PATH.slice(CI_WORKFLOW_PATH.lastIndexOf('/') + 1);

type RunOutcome = { added: number } | { refused: string } | { empty: true };

export class CiIngestService {
  /** Runs that need no second look: without an artifact (null) or refused (the reason). */
  private readonly skipped = new Map<string, string | null>();

  constructor(private readonly deps: CiDeps) {}

  async refresh(workspaceId: string): Promise<{ added: number; errors: { repo: string; message: string }[] }> {
    const installations = await this.deps.ciRepo.listInstallations(workspaceId);
    const byRepo = new Map<string, Installation[]>();
    for (const i of installations) byRepo.set(i.repo, [...(byRepo.get(i.repo) ?? []), i]);

    let added = 0;
    const errors: { repo: string; message: string }[] = [];
    for (const [repo, inRepo] of byRepo) {
      const fail = (message: string) => errors.push({ repo, message });
      try {
        const [owner = '', name = ''] = repo.split('/');
        const ref: RepoRef = { owner, name };
        const github = await this.deps.ciGitHub();
        const runs = await github.listWorkflowRuns(ref, WORKFLOW_FILE, RUNS_PER_REPO);
        const known = await this.deps.ciRepo.knownRuns(workspaceId, repo, runs.map((r) => r.id));

        for (const run of runs) {
          if (known.has(`${run.id}#${run.attempt}`)) continue;
          const key = `${workspaceId}:${repo}:${run.id}#${run.attempt}`;
          const seen = this.skipped.get(key);
          if (seen !== undefined) {
            if (seen !== null) fail(seen);
            continue;
          }
          try {
            const outcome = await this.ingest(workspaceId, github, ref, repo, run, inRepo);
            if ('refused' in outcome) {
              const reason = `Run ${run.id}: ${outcome.refused}`;
              this.skipped.set(key, reason);
              fail(reason);
            } else if ('empty' in outcome) {
              this.skipped.set(key, null);
            } else {
              added += outcome.added;
            }
          } catch (err) {
            fail(`Run ${run.id}: ${message(err)}`); // transient: asked again next time
          }
        }
      } catch (err) {
        fail(message(err));
      }
    }
    return { added, errors };
  }

  private async ingest(
    workspaceId: string,
    github: CiGitHub,
    ref: RepoRef,
    repo: string,
    run: CiWorkflowRun,
    installations: Installation[],
  ): Promise<RunOutcome> {
    const wrongRun = checkEvent(run) ?? checkWorkflowPath(run);
    if (wrongRun) return { refused: wrongRun };

    const [latest] = (await github.listArtifacts(ref, run.id))
      .filter((a) => a.name === CI_ARTIFACT_NAME)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (!latest || latest.expired) return { empty: true };

    const tooLarge = checkSize(latest.sizeBytes);
    if (tooLarge) return { refused: tooLarge };
    const zip = await github.downloadArtifact(ref, latest.id);
    const badArchive =
      checkSize(zip.length) ?? checkDigest(latest.digest, createHash('sha256').update(zip).digest('hex'));
    if (badArchive) return { refused: badArchive };

    let text: string;
    try {
      const entry = listZipEntries(zip).find((e) => e.name === RESULT_FILE);
      if (!entry) return { refused: `the artifact has no ${RESULT_FILE}` };
      const bigFile = checkSize(entry.size);
      if (bigFile) return { refused: bigFile };
      text = readZipEntry(zip, entry, MAX_ARTIFACT_BYTES).toString('utf8');
    } catch (err) {
      if (err instanceof ZipError) return { refused: `the artifact archive is unreadable (${err.reason})` };
      throw err;
    }

    const parsed = parseArtifact(text);
    if ('refused' in parsed) return parsed;
    const { artifact } = parsed;
    const mismatch =
      checkRepository(artifact, run) ?? checkHeadSha(artifact, run) ?? checkRunIdentity(artifact, run);
    if (mismatch) return { refused: mismatch };
    // GitHub leaves the run's list empty for some pull requests (e.g. from a fork).
    const pullNumbers = run.pullNumbers.includes(artifact.pr_number)
      ? run.pullNumbers
      : await github.pullNumbersForCommit(ref, run.headSha);
    const wrongPull = checkPullNumber(artifact, pullNumbers);
    if (wrongPull) return { refused: wrongPull };

    if (artifact.agents.length === 0) return { empty: true };
    const rows = artifact.agents.map((agent) => toNewRun(agent, artifact, repo, run, installations));
    return { added: await this.deps.ciRepo.saveRuns(workspaceId, rows) };
  }
}

function message(err: unknown): string {
  return err instanceof AppError ? err.message : 'Refresh failed';
}

/** The repository, the link and the time come from GitHub, never from the artifact. */
function toNewRun(
  agent: CiAgentResult,
  artifact: CiResultArtifact,
  repo: string,
  run: CiWorkflowRun,
  installations: Installation[],
): NewCiRun {
  const installation = installations.find((i) => i.slug === agent.slug);
  const agentName = installation?.agentName ?? agent.name;
  const trace: CiRunTrace = {
    config: {
      agent: agentName,
      version: agent.agent_version === null ? null : String(agent.agent_version),
      provider: 'openrouter',
      model: agent.model ?? '',
      pr: artifact.pr_number,
      source: 'ci',
    },
    stats: {
      duration_ms: agent.duration_ms,
      tokens_in: agent.tokens_in,
      tokens_out: agent.tokens_out,
      cost_usd: agent.cost_usd,
      findings: agent.critical + agent.warning + agent.suggestion,
      grounding: agent.grounding ?? '',
    },
    prompt_assembly: { system: '', user: '' },
    tool_calls: [],
    raw_output: '',
    memory_pulled: [],
    specs_read: [],
    log: [],
    ci: {
      manifest_schema_version: agent.manifest_schema_version,
      agent_version: agent.agent_version,
      content_hash: agent.content_hash,
      content_hash_matches: agent.content_hash_matches,
      skills: agent.skills,
      runner: artifact.runner,
      repository: repo,
      head_sha: run.headSha,
      base_sha: artifact.base_sha,
      github_run_id: run.id,
      run_attempt: run.attempt,
      github_url: run.htmlUrl,
    },
  };
  return {
    installationId: installation?.id ?? null,
    agentId: installation?.agentId ?? null,
    repo,
    agentSlug: agent.slug,
    agentName,
    agentVersion: agent.agent_version,
    prNumber: artifact.pr_number,
    headSha: run.headSha,
    githubRunId: run.id,
    runAttempt: run.attempt,
    ranAt: new Date(run.createdAt),
    status: agent.status,
    verdict: agent.verdict,
    error: agent.error,
    critical: agent.critical,
    warning: agent.warning,
    suggestion: agent.suggestion,
    durationMs: agent.duration_ms,
    costUsd: agent.cost_usd,
    costSource: agent.cost_usd === null ? null : (agent.cost_source ?? null),
    githubUrl: run.htmlUrl,
    model: agent.model,
    tokensIn: agent.tokens_in,
    tokensOut: agent.tokens_out,
    score: agent.score,
    blockers: agent.blockers,
    grounding: agent.grounding,
    trace,
  };
}
