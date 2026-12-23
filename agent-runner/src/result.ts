import { writeFileSync } from 'node:fs';
import { CI_ARTIFACT_NAME, CiResultArtifact, type CiAgentResult, type CiRunner } from '@devdigest/shared';
import type { PullEvent } from './event.js';

// Replaced by esbuild (build.mjs).
declare const __RUNNER_VERSION__: string;
declare const __DEPENDENCIES__: Record<string, string>;

/** An error as it may appear in the log, the review and the artifact: no keys, one line, short. */
export function cleanError(err: unknown): string {
  let text = err instanceof Error ? err.message : String(err);
  for (const secret of [process.env.OPENROUTER_API_KEY, process.env.GITHUB_TOKEN]) {
    if (secret) text = text.replaceAll(secret, '***');
  }
  // `::` starts a GitHub Actions workflow command.
  return text.replace(/[\r\n]+/g, ' ').replace(/::+/g, ':').slice(0, 500);
}

function runner(): CiRunner {
  return { version: __RUNNER_VERSION__, node: process.version, dependencies: __DEPENDENCIES__ };
}

export function writeResult(event: PullEvent, agents: CiAgentResult[]): void {
  const artifact = CiResultArtifact.parse({
    schema_version: 1,
    runner: runner(),
    repository_id: event.repositoryId,
    repository: event.repository,
    pr_number: event.number,
    head_sha: event.headSha,
    base_sha: event.baseSha,
    github_run_id: event.runId,
    run_attempt: event.runAttempt,
    agents,
  });
  writeFileSync(`${CI_ARTIFACT_NAME}.json`, `${JSON.stringify(artifact, null, 2)}\n`);
}
