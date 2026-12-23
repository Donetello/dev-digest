import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import { AgentManifest, CiSlug, manifestHashInput } from '@devdigest/shared';

export interface LoadedAgent {
  /** The manifest's file name without extension. */
  slug: string;
  /** null: the manifest could not be read. */
  manifest: AgentManifest | null;
  skillTexts: string[];
  hashMatches: boolean | null;
  /** Set: this agent cannot review. */
  error: string | null;
}

function readManifest(file: string): AgentManifest {
  const parsed = AgentManifest.safeParse(parseYaml(readFileSync(file, 'utf8')));
  if (parsed.success) return parsed.data;
  const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
  throw new Error(`invalid manifest: ${issues}`);
}

function loadAgent(dir: string, slug: string): LoadedAgent {
  const agent: LoadedAgent = { slug, manifest: null, skillTexts: [], hashMatches: null, error: null };
  try {
    const manifest = readManifest(path.join(dir, 'agents', `${slug}.yaml`));
    agent.manifest = manifest;
    for (const skill of manifest.skills) {
      const file = path.join(dir, 'skills', slug, `${skill.slug}.md`);
      if (!existsSync(file)) throw new Error(`skill file is missing: ${slug}/${skill.slug}.md`);
      agent.skillTexts.push(readFileSync(file, 'utf8'));
    }
    const { content_hash: expected, ...rest } = manifest;
    const actual = createHash('sha256').update(manifestHashInput(rest, agent.skillTexts)).digest('hex');
    agent.hashMatches = actual === expected;
  } catch (err) {
    agent.error = err instanceof Error ? err.message : String(err);
  }
  return agent;
}

/** `.devdigest/agents/*.yaml` of the checked-out base branch, in name order. */
export function loadAgents(root: string): LoadedAgent[] {
  const dir = path.join(root, '.devdigest');
  const agentsDir = path.join(dir, 'agents');
  if (!existsSync(agentsDir)) return [];
  return readdirSync(agentsDir)
    .filter((name) => name.endsWith('.yaml'))
    .sort()
    .map((name) => {
      const slug = name.slice(0, -'.yaml'.length);
      if (!CiSlug.safeParse(slug).success) throw new Error(`agent file name is not a slug: ${name}`);
      return loadAgent(dir, slug);
    });
}
