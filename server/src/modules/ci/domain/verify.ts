/**
 * The nine checks an artifact passes before anything of it is written. Each
 * returns why it refused, or null. The artifact is untrusted: it is compared
 * with what the GitHub API says about the run that produced it.
 */
import { CI_WORKFLOW_PATH, CiResultArtifact } from '@devdigest/shared';
import type { CiRunFacts } from './types.js';

/** Upper bound of the artifact archive and of the file in it. */
export const MAX_ARTIFACT_BYTES = 1024 * 1024;

export type Refusal = string | null;

// 1
export function checkEvent(run: CiRunFacts): Refusal {
  return run.event === 'pull_request' ? null : 'the run was not started by a pull_request event';
}

// 2
export function checkWorkflowPath(run: CiRunFacts): Refusal {
  return run.path === CI_WORKFLOW_PATH ? null : 'the run belongs to another workflow file';
}

// 3 (the archive and the file in it)
export function checkSize(bytes: number): Refusal {
  return bytes <= MAX_ARTIFACT_BYTES ? null : 'the artifact is larger than 1 MB';
}

// 4
export function checkDigest(digest: string | null, sha256Hex: string): Refusal {
  if (!digest) return 'GitHub reports no digest for the artifact';
  return digest === `sha256:${sha256Hex}` ? null : 'the downloaded artifact does not match its digest';
}

// 5
export function parseArtifact(text: string): { artifact: CiResultArtifact } | { refused: string } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { refused: 'the result file is not JSON' };
  }
  const parsed = CiResultArtifact.safeParse(json);
  return parsed.success ? { artifact: parsed.data } : { refused: 'the result file does not match the schema' };
}

// 6
export function checkRepository(artifact: CiResultArtifact, run: CiRunFacts): Refusal {
  return artifact.repository_id === run.repositoryId ? null : 'the result names another repository';
}

// 7
export function checkHeadSha(artifact: CiResultArtifact, run: CiRunFacts): Refusal {
  return artifact.head_sha === run.headSha ? null : 'the result names another commit';
}

// 8
export function checkRunIdentity(artifact: CiResultArtifact, run: CiRunFacts): Refusal {
  return artifact.github_run_id === run.id && artifact.run_attempt === run.attempt
    ? null
    : 'the result names another run or attempt';
}

// 9
export function checkPullNumber(artifact: CiResultArtifact, pullNumbers: number[]): Refusal {
  return pullNumbers.includes(artifact.pr_number) ? null : 'the pull request does not belong to the run';
}
