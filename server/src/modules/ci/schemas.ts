import type { CiInstallation, CiRun } from '@devdigest/shared';
import { installationStatus } from './domain/installation.js';
import type { CiRunRecord, Installation } from './domain/types.js';

export {
  AgentCi,
  CiExport,
  CiExportInput,
  CiPreview,
  CiPreviewInput,
  CiRefreshResult,
  CiRunList,
} from '@devdigest/shared';

export function toRunDto(r: CiRunRecord): CiRun {
  return {
    id: r.id,
    repo: r.repo,
    pr_number: r.prNumber,
    agent_id: r.agentId,
    agent: r.agentName,
    agent_version: r.agentVersion,
    status: r.status,
    verdict: r.verdict,
    error: r.error,
    critical: r.critical,
    warning: r.warning,
    suggestion: r.suggestion,
    cost_usd: r.costUsd,
    duration_ms: r.durationMs,
    head_sha: r.headSha,
    github_url: r.githubUrl,
    ran_at: r.ranAt.toISOString(),
  };
}

export function toInstallationDto(i: Installation, lastRun: CiRunRecord | null): CiInstallation {
  return {
    id: i.id,
    agent_id: i.agentId,
    repo_id: i.repoId,
    repo: i.repo,
    slug: i.slug,
    target_type: i.targetType,
    status: installationStatus(lastRun !== null, i.prUrl),
    agent_version: i.agentVersion,
    workflow_version: i.workflowVersion,
    pr_url: i.prUrl,
    installed_at: i.installedAt.toISOString(),
    last_run: lastRun ? toRunDto(lastRun) : null,
  };
}
