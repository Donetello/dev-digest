import { readFileSync } from 'node:fs';
import { z } from 'zod';

const Sha = z.string().regex(/^[0-9a-f]{40}$/);

const EventFile = z.object({
  pull_request: z.object({
    number: z.number().int().positive(),
    title: z.string(),
    body: z.string().nullable(),
    user: z.object({ login: z.string() }),
    head: z.object({ sha: Sha }),
    base: z.object({ sha: Sha }),
  }),
  repository: z.object({
    id: z.number().int().positive(),
    full_name: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
  }),
});

const RunEnv = z.object({
  GITHUB_EVENT_NAME: z.literal('pull_request'),
  GITHUB_EVENT_PATH: z.string().min(1),
  GITHUB_RUN_ID: z.string().regex(/^\d{1,20}$/),
  GITHUB_RUN_ATTEMPT: z.coerce.number().int().positive(),
});

export interface PullEvent {
  number: number;
  /** Author-controlled: data only. */
  title: string;
  body: string | null;
  author: string;
  headSha: string;
  baseSha: string;
  repositoryId: number;
  repository: string;
  runId: string;
  runAttempt: number;
}

export function readEvent(env: NodeJS.ProcessEnv): PullEvent {
  const run = RunEnv.parse(env);
  const event = EventFile.parse(JSON.parse(readFileSync(run.GITHUB_EVENT_PATH, 'utf8')));
  const pull = event.pull_request;
  return {
    number: pull.number,
    title: pull.title,
    body: pull.body,
    author: pull.user.login,
    headSha: pull.head.sha,
    baseSha: pull.base.sha,
    repositoryId: event.repository.id,
    repository: event.repository.full_name,
    runId: run.GITHUB_RUN_ID,
    runAttempt: run.GITHUB_RUN_ATTEMPT,
  };
}
