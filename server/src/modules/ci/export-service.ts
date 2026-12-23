import { CI_BRANCH, CI_RUNNER_PATH, CI_WORKFLOW_PATH } from '@devdigest/shared';
import { AppError, ConfigError, ExternalServiceError, NotFoundError } from '../../platform/errors.js';
import { writeZip } from '../../platform/zip-writer.js';
import type { CiGitHub } from '../../platform/ports.js';
import { freeSlug, slugify } from './domain/slug.js';
import { generateWorkflow, WORKFLOW_VERSION } from './domain/workflow.js';
import type {
  CiAgent,
  CiExportFile,
  CiExportSettings,
  CiRepoRef,
  Installation,
} from './domain/types.js';
import { buildCiFiles, checkWorkflow } from './files.js';
import type { CiDeps } from './ports.js';

const DEFAULT_SETTINGS: CiExportSettings = { triggers: ['opened', 'synchronize'], post_as: 'github_review' };
const SECRET_NAME = 'OPENROUTER_API_KEY';
const PR_TITLE = 'Add DevDigest CI review';

export interface CiExportRequest extends CiExportSettings {
  repo_id: string;
  action: 'open_pr' | 'zip';
  /** null: generate the workflow. */
  workflow_yaml: string | null;
}

export class CiExportService {
  constructor(private readonly deps: CiDeps) {}

  async preview(
    workspaceId: string,
    agentId: string,
    input: { repo_id: string; settings: CiExportSettings | null },
  ) {
    const { agent, repo, slug, installations } = await this.load(workspaceId, agentId, input.repo_id);
    const latest = installations[0];
    const settings =
      input.settings ?? (latest ? { triggers: latest.triggers, post_as: latest.postAs } : DEFAULT_SETTINGS);
    let files = await this.files(agent, slug, settings);
    // A hand-edited workflow is kept until the caller sends its own settings.
    const edited = input.settings === null && latest?.workflowEdited === true;
    if (edited) files = withWorkflow(files, latest.workflowYaml);
    const runner = await this.runner();

    return {
      repo: repo.fullName,
      slug,
      files,
      runner: { path: CI_RUNNER_PATH, size_bytes: runner.sizeBytes, sha256: runner.sha256 },
      settings,
      workflow_edited: edited,
      secret_status: await this.secretStatus(repo),
      secrets_url: `https://github.com/${repo.owner}/${repo.name}/settings/secrets/actions`,
    };
  }

  async export(workspaceId: string, agentId: string, input: CiExportRequest) {
    const { agent, repo, slug } = await this.load(workspaceId, agentId, input.repo_id);
    const settings: CiExportSettings = { triggers: input.triggers, post_as: input.post_as };
    const generated = generateWorkflow(settings);
    const workflow = input.workflow_yaml === null ? generated : input.workflow_yaml.replace(/\r\n/g, '\n');
    const refused = checkWorkflow(workflow);
    if (refused) throw new AppError('ci_workflow_invalid', refused, 422);

    const files = withWorkflow(await this.files(agent, slug, settings), workflow);
    const runner = await this.runner();
    const all = [
      ...files.map(({ path, contents }) => ({ path, contents })),
      { path: CI_RUNNER_PATH, contents: runner.contents },
    ];

    let prUrl: string | null = null;
    let zip: Buffer | null = null;
    if (input.action === 'open_pr') prUrl = await this.openPr(await this.deps.ciGitHub(), repo, all);
    else zip = writeZip(all);

    const installation = await this.deps.ciRepo.saveInstallation({
      workspaceId,
      agentId: agent.id,
      repoId: repo.id,
      repo: repo.fullName,
      slug,
      targetType: 'gha',
      agentVersion: agent.version,
      workflowVersion: WORKFLOW_VERSION,
      triggers: settings.triggers,
      postAs: settings.post_as,
      workflowYaml: workflow,
      workflowEdited: workflow !== generated,
      prUrl,
    });

    const lastRuns = await this.deps.ciRepo.lastRuns(workspaceId, [installation.id]);

    return {
      installation,
      lastRun: lastRuns.get(installation.id) ?? null,
      prUrl,
      zipName: zip ? `devdigest-ci-${slug}.zip` : null,
      zipBase64: zip ? zip.toString('base64') : null,
    };
  }

  /** The agent and the repository of the workspace, and the slug this export uses. */
  private async load(workspaceId: string, agentId: string, repoId: string) {
    const agent = await this.deps.ciRepo.getAgent(workspaceId, agentId);
    if (!agent) throw new NotFoundError('Agent not found');
    const repo = await this.deps.ciRepo.getRepo(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repository not found');
    if (agent.provider !== 'openrouter') {
      throw new AppError('ci_provider_unsupported', 'Export to CI supports OpenRouter agents only.', 422);
    }
    const installations = await this.deps.ciRepo.listInstallations(workspaceId, { repo: repo.fullName });
    const slug = await this.slug(workspaceId, agent, installations);
    return { agent, repo, slug, installations };
  }

  /** Fixed at the first export: this repository's installation wins, then another one of the agent. */
  private async slug(workspaceId: string, agent: CiAgent, inRepo: Installation[]): Promise<string> {
    const own = inRepo.find((i) => i.agentId === agent.id);
    if (own) return own.slug;
    const taken = new Set(inRepo.map((i) => i.slug));
    const [elsewhere] = await this.deps.ciRepo.listInstallations(workspaceId, { agentId: agent.id });
    if (elsewhere && !taken.has(elsewhere.slug)) return elsewhere.slug;
    return freeSlug(slugify(agent.name, 'agent', agent.id), taken);
  }

  private async files(agent: CiAgent, slug: string, settings: CiExportSettings): Promise<CiExportFile[]> {
    const skills = await this.deps.ciRepo.listSkillLinks(agent.id);
    return buildCiFiles({ agent, skills, slug, settings });
  }

  private async runner() {
    const runner = await this.deps.runnerBundle.read();
    if (!runner) {
      throw new ConfigError('The CI runner is not built. Run: cd agent-runner && npm install && npm run build');
    }
    return runner;
  }

  private async secretStatus(repo: CiRepoRef): Promise<'set' | 'not_set' | 'unknown'> {
    try {
      const github = await this.deps.ciGitHub();
      return await github.repoSecretStatus(repo, SECRET_NAME);
    } catch {
      return 'unknown'; // no token
    }
  }

  /** Commits to `devdigest/ci` only, never to the base branch. */
  private async openPr(
    github: CiGitHub,
    repo: CiRepoRef,
    files: { path: string; contents: string }[],
  ): Promise<string> {
    try {
      const open = await github.findOpenPr(repo, CI_BRANCH);
      // With no open PR the branch restarts from the base: what it held was merged or dropped.
      await github.commitFiles(repo, {
        branch: CI_BRANCH,
        base: repo.defaultBranch,
        message: PR_TITLE,
        files,
        fresh: !open,
      });
      if (open) return open.url;
      const pr = await github.openPullRequest(repo, {
        title: PR_TITLE,
        head: CI_BRANCH,
        base: repo.defaultBranch,
        body: prBody(files.map((f) => f.path)),
      });
      return pr.url;
    } catch (err) {
      const status = err instanceof ExternalServiceError ? (err.details as { status?: number })?.status : undefined;
      if (status !== 403 && status !== 404) throw err;
      throw new AppError(
        'ci_token_permission',
        `The GitHub token cannot write to ${repo.fullName}. A fine-grained token needs Contents, Workflows and ` +
          'Pull requests: write; a classic token needs the "repo" and "workflow" scopes.',
        422,
      );
    }
  }
}

function withWorkflow(files: CiExportFile[], contents: string): CiExportFile[] {
  return files.map((f) => (f.path === CI_WORKFLOW_PATH ? { ...f, contents } : f));
}

function prBody(paths: string[]): string {
  return [
    'Adds DevDigest AI review for pull requests (GitHub Actions).',
    '',
    '### Files',
    ...paths.map((p) => `- \`${p}\``),
    '',
    '### Before merging',
    `- Add the Actions secret \`${SECRET_NAME}\`: it is not copied by this export.`,
    '- The check blocks a merge only after you make it required in a ruleset or branch protection.',
    '- Residual risk: anyone with write access can change the workflow in their own pull request and reach the ' +
      'secret. Protect `.github/` and `.devdigest/` with CODEOWNERS and set a spending limit on the key.',
    '',
  ].join('\n');
}
