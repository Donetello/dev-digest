import { createHash } from 'node:crypto';
import { parse, stringify } from 'yaml';
import { AgentManifest, CI_WORKFLOW_PATH, manifestHashInput } from '@devdigest/shared';
import { buildManifest } from './domain/manifest.js';
import { generateWorkflow } from './domain/workflow.js';
import type { CiAgent, CiExportFile, CiExportSettings, CiSkillLink } from './domain/types.js';

/** The files of an export, without the runner bundle. */
export function buildCiFiles(input: {
  agent: CiAgent;
  skills: CiSkillLink[];
  slug: string;
  settings: CiExportSettings;
}): CiExportFile[] {
  const draft = buildManifest(input.agent, input.skills, input.slug);
  const contentHash = createHash('sha256')
    .update(manifestHashInput(draft.manifest, draft.skills.map((s) => s.text)))
    .digest('hex');
  const yaml = stringify({ ...draft.manifest, content_hash: contentHash }, { lineWidth: 0 });
  // What the runner will read must pass the schema the runner applies.
  AgentManifest.parse(parse(yaml));

  const file = (path: string, contents: string): CiExportFile => ({ path, contents, editable: false });
  return [
    file(`.devdigest/agents/${input.slug}.yaml`, yaml),
    // A folder per agent: two agents of one repository may have skills of the same name.
    ...draft.skills.map((s) => file(`.devdigest/skills/${input.slug}/${s.slug}.md`, s.text)),
    // One newline: GitHub may refuse a file with no content at all.
    file('.devdigest/memory.jsonl', '\n'),
    { path: CI_WORKFLOW_PATH, contents: generateWorkflow(input.settings), editable: true },
  ];
}

/** Why a (possibly hand-edited) workflow is refused, or null. */
export function checkWorkflow(yaml: string): string | null {
  if (yaml.includes('pull_request_target')) {
    return 'The workflow must not use pull_request_target: it runs with secrets on code from forks.';
  }
  let doc: unknown;
  try {
    doc = parse(yaml);
  } catch {
    return 'The workflow is not valid YAML.';
  }
  if (typeof doc !== 'object' || doc === null || Array.isArray(doc) || !('on' in doc) || !('jobs' in doc)) {
    return 'The workflow must be a YAML object with "on" and "jobs".';
  }
  if (!onlyPullRequest(doc.on)) {
    return 'The workflow must have "pull_request" as its only trigger.';
  }
  return null;
}

/** `on` as a name, a list or a map. */
function onlyPullRequest(on: unknown): boolean {
  if (typeof on !== 'object' || on === null) return on === 'pull_request';
  const events = Array.isArray(on) ? on : Object.keys(on);
  return events.length === 1 && events[0] === 'pull_request';
}
