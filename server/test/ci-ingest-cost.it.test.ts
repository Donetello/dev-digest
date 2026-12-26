import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CI_ARTIFACT_NAME, CI_WORKFLOW_PATH, type CiAgentResult, type CiResultArtifact } from '@devdigest/shared';
import { dockerAvailable, startPg, type PgFixture } from './helpers/pg.js';
import { buildZip } from './helpers/zip-builder.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { CiIngestService } from '../src/modules/ci/ingest-service.js';
import { CiRepository } from '../src/modules/ci/repository.js';
import type { CiDeps } from '../src/modules/ci/ports.js';
import type { CiGitHub } from '../src/platform/ports.js';

/** SPEC-06 — the source of a cost survives the way from a CI artifact to the stored run. */
const d = (await dockerAvailable()) ? describe : describe.skip;

const SHA = 'a'.repeat(40);

const result = (slug: string, over: Partial<CiAgentResult>): CiAgentResult => ({
  slug,
  name: slug,
  manifest_schema_version: null,
  agent_version: null,
  content_hash: null,
  content_hash_matches: null,
  skills: [],
  model: 'm1',
  status: 'no_findings',
  error: null,
  verdict: 'comment',
  critical: 0,
  warning: 0,
  suggestion: 0,
  blockers: 0,
  score: 100,
  grounding: null,
  tokens_in: 1,
  tokens_out: 1,
  cost_usd: 0.01,
  duration_ms: 1,
  ...over,
});

d('cost source of an ingested CI run', () => {
  let pg: PgFixture;
  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  it('is stored as reported, and stays unknown for the artifact of an older runner', async () => {
    const db = pg.handle.db;
    const [agent] = await db.select().from(t.agents).limit(1);
    const workspaceId = agent!.workspaceId;
    await db.insert(t.ciInstallations).values({
      workspaceId,
      agentId: agent!.id,
      repo: 'acme/ci',
      slug: 'billed',
      targetType: 'gha',
      agentVersion: 1,
      workflowVersion: 1,
      triggers: ['opened'],
      postAs: 'none',
      workflowYaml: '',
    });
    const artifact: CiResultArtifact = {
      schema_version: 1,
      runner: { version: '1', node: '22', dependencies: {} },
      repository_id: 5,
      repository: 'acme/ci',
      pr_number: 7,
      head_sha: SHA,
      base_sha: SHA,
      github_run_id: '100',
      run_attempt: 1,
      agents: [
        result('billed', { cost_source: 'billed' }),
        result('estimate', { cost_source: 'estimate' }),
        result('older', {}),
        result('no-cost', { cost_usd: null, cost_source: null, status: 'failed', error: 'x' }),
      ],
    };
    const zip = buildZip([{ name: `${CI_ARTIFACT_NAME}.json`, data: JSON.stringify(artifact) }]);
    const github = {
      listWorkflowRuns: async () => [
        {
          id: '100',
          attempt: 1,
          event: 'pull_request',
          path: CI_WORKFLOW_PATH,
          headSha: SHA,
          repositoryId: 5,
          htmlUrl: 'https://github.com/acme/ci/actions/runs/100',
          createdAt: '2026-12-20T10:00:00Z',
          pullNumbers: [7],
        },
      ],
      listArtifacts: async () => [
        {
          id: 1,
          name: CI_ARTIFACT_NAME,
          sizeBytes: zip.length,
          digest: `sha256:${createHash('sha256').update(zip).digest('hex')}`,
          expired: false,
          createdAt: '2026-12-20T10:01:00Z',
        },
      ],
      downloadArtifact: async () => zip,
    } as unknown as CiGitHub;
    const deps = { ciRepo: new CiRepository(db), ciGitHub: async () => github } as unknown as CiDeps;

    expect(await new CiIngestService(deps).refresh(workspaceId)).toEqual({ added: 4, errors: [] });
    const runs = (await db.select().from(t.agentRuns)).filter((r) => r.source === 'ci');
    // The run of the installed agent goes by the agent's name, not by the slug.
    expect(Object.fromEntries(runs.map((r) => [r.agentName, r.costSource]))).toEqual({
      [agent!.name]: 'billed',
      estimate: 'estimate',
      older: null,
      'no-cost': null,
    });
  });
});
