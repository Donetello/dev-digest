import { parseUnifiedDiff } from '@devdigest/reviewer-core';
import { CI_RUNNER_PATH, CiPostAs, type UnifiedDiff } from '@devdigest/shared';
import { readEvent, type PullEvent } from './event.js';
import { GitHubClient } from './github.js';
import { loadAgents, type LoadedAgent } from './manifests.js';
import { compose, publish, writeSummary } from './publish.js';
import { cleanError, writeResult } from './result.js';
import { failedOutcome, reviewAgent, type AgentOutcome } from './review.js';

const RUNNER_NOTICE = `This pull request changes \`${CI_RUNNER_PATH}\`, which DevDigest does not review. Check where the new file comes from.`;

/** Drop the bundled runner from the diff: it is generated and far too large to review. Only that one file. */
function withoutRunner(diff: string): { diff: string; runnerChanged: boolean } {
  // The same path on both sides: a rename into or out of it stays in the review.
  const header = `diff --git a/${CI_RUNNER_PATH} b/${CI_RUNNER_PATH}\n`;
  // Only a real `\n` starts a line: the `m` flag would also split at `\r` or U+2028 inside an added line.
  const sections = diff.split(/(?<=\n)(?=diff --git )/);
  const kept = sections.filter((section) => !section.startsWith(header));
  return { diff: kept.join(''), runnerChanged: kept.length < sections.length };
}

/** For the whole run; the workflow kills the job after 15 minutes, with nothing written. */
const RUN_LIMIT_MS = 12 * 60_000;

async function reviewAll(
  agents: LoadedAgent[],
  diff: UnifiedDiff,
  event: PullEvent,
  deadline: number,
): Promise<AgentOutcome[]> {
  const outcomes: AgentOutcome[] = [];
  for (const agent of agents) outcomes.push(await reviewAgent(agent, diff, event, deadline));
  return outcomes;
}

async function main(): Promise<number> {
  const deadline = Date.now() + RUN_LIMIT_MS;
  const event = readEvent(process.env);
  const agents = loadAgents(process.cwd());
  if (agents.length === 0) {
    console.log('::notice::DevDigest has no agents in .devdigest/agents');
    return 0;
  }
  for (const agent of agents) {
    if (agent.hashMatches === false) console.log(`::warning::agent ${agent.slug}: content hash differs from the manifest`);
  }

  const github = new GitHubClient({
    apiUrl: process.env.GITHUB_API_URL ?? 'https://api.github.com',
    token: process.env.GITHUB_TOKEN,
    repository: event.repository,
  });

  let outcomes: AgentOutcome[];
  let diff: UnifiedDiff | null = null;
  let notice: string | null = null;
  try {
    const reviewed = withoutRunner(await github.getDiff(event.baseSha, event.headSha));
    if (reviewed.runnerChanged) {
      notice = RUNNER_NOTICE;
      console.log(`::warning::${notice}`);
    }
    diff = parseUnifiedDiff(reviewed.diff);
    outcomes = await reviewAll(agents, diff, event, deadline);
  } catch (err) {
    const reason = `could not get the diff: ${cleanError(err)}`;
    outcomes = agents.map((agent) => failedOutcome(agent, reason));
  }

  writeResult(
    event,
    outcomes.map((o) => o.result),
  );
  for (const { result } of outcomes) {
    console.log(
      `agent ${result.slug}: ${result.status}, critical=${result.critical} warning=${result.warning} ` +
        `suggestion=${result.suggestion}${result.error ? ` error: ${result.error}` : ''}`,
    );
  }

  // Order: artifact (above), then publication, then the exit code.
  const publication = compose(outcomes, diff, notice);
  writeSummary(publication.body);
  let published = true;
  try {
    const postAs = CiPostAs.parse(process.env.DEVDIGEST_POST_AS ?? 'github_review');
    await publish(postAs, github, event, publication);
  } catch (err) {
    published = false;
    console.log(`::error::could not publish the review: ${cleanError(err)}`);
  }

  const failed = outcomes.some((o) => o.result.status === 'failed' || o.result.blockers > 0);
  return failed || !published ? 1 : 0;
}

main().then(
  (code) => {
    process.exitCode = code;
    // A request abandoned at the time limit would keep the process alive.
    setTimeout(() => process.exit(), 5_000).unref();
  },
  (err) => {
    console.log(`::error::${cleanError(err)}`);
    process.exitCode = 1;
  },
);
