import type { AgentManifest } from '@devdigest/shared';
import { freeSlug, slugify } from './slug.js';
import type { CiAgent, CiSkill, CiSkillLink } from './types.js';

/** The runner hashes the files as they lie on disk, so line endings are fixed before hashing. */
const lf = (text: string): string => text.replace(/\r\n/g, '\n');

/** The skill file: the same block as a local review puts in the prompt (`formatSkillBlock`), plus a newline. */
function skillText(s: CiSkill): string {
  return lf(`### Skill: ${s.name} (${s.type}, v${s.version})\n${s.description}\n\n${s.body.trim()}\n`);
}

export interface ManifestDraft {
  /** The manifest without its hash. */
  manifest: Omit<AgentManifest, 'content_hash' | 'provider'> & { provider: 'openrouter' };
  /** Skill files in manifest order. */
  skills: { slug: string; text: string }[];
}

/** Only skills enabled both on the link and on the skill itself reach the manifest. */
export function buildManifest(agent: CiAgent, links: CiSkillLink[], slug: string): ManifestDraft {
  const taken = new Set<string>();
  const refs: { slug: string; version: number }[] = [];
  const skills: ManifestDraft['skills'] = [];
  for (const { enabled, skill } of links) {
    if (!enabled || !skill.enabled) continue;
    const skillSlug = freeSlug(slugify(skill.name, 'skill', skill.id), taken);
    taken.add(skillSlug);
    refs.push({ slug: skillSlug, version: skill.version });
    skills.push({ slug: skillSlug, text: skillText(skill) });
  }
  return {
    manifest: {
      schema_version: 1,
      slug,
      // `AgentManifest` caps the name; the cut must not leave half of a surrogate pair.
      name: agent.name.slice(0, 200).replace(/[\uD800-\uDBFF]$/, ''),
      agent_version: agent.version,
      provider: 'openrouter',
      model: agent.model,
      system_prompt: lf(agent.systemPrompt),
      skills: refs,
      strategy: agent.strategy,
      ci_fail_on: agent.ciFailOn,
    },
    skills,
  };
}
