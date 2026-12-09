/**
 * Skills — domain rules (no I/O).
 *
 * A skill is a markdown block that goes into an agent's prompt. Its body is
 * versioned: a new version is written ONLY when the body changes (an edit or a
 * restore of a different body), so eval runs and traces stay tied to the exact
 * text they used. Name, description, type and the enabled switch are edited in
 * place.
 */
import type { SkillImportWarning, SkillSource, SkillType } from '@devdigest/shared';

export type { SkillSource, SkillType };

export interface SkillRecord {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  type: SkillType;
  source: SkillSource;
  body: string;
  enabled: boolean;
  /** False for an imported skill until it is first enabled; never goes back. */
  vetted: boolean;
  version: number;
  createdAt: Date;
}

/** A skill plus how many agents link it (counted from agent_skills, not stored). */
export interface SkillWithUsage extends SkillRecord {
  agentCount: number;
}

export type NewSkill = Pick<SkillRecord, 'name' | 'description' | 'type' | 'body' | 'enabled' | 'source' | 'vetted'>;

export type ImportedSource = 'imported_file' | 'imported_url' | 'community' | 'extracted';

/**
 * A new skill. An imported one (with a `source`) always starts disabled and
 * unvetted, whatever `enabled` says; a manual one is vetted and on by default.
 * An extracted one is always a `convention`: its body was reviewed in the
 * create modal, so turning it on there counts as vetting (off by default).
 */
export function newSkill(input: {
  name: string;
  description: string;
  type: SkillType;
  body: string;
  enabled?: boolean;
  source?: ImportedSource;
}): NewSkill {
  const { enabled, source, ...fields } = input;
  if (source === 'extracted') {
    const on = enabled === true;
    return { ...fields, type: 'convention', source, enabled: on, vetted: on };
  }
  if (source) return { ...fields, source, enabled: false, vetted: false };
  return { ...fields, source: 'manual', enabled: enabled ?? true, vetted: true };
}

/** One entry of a skill's history, without its body (the list never shows it). */
export interface SkillVersionSummary {
  version: number;
  note: string | null;
  createdAt: Date;
}

export interface SkillVersionRecord extends SkillVersionSummary {
  body: string;
}

export interface SkillPatch {
  name?: string;
  description?: string;
  type?: SkillType;
  body?: string;
  enabled?: boolean;
  vetted?: boolean;
}

/** What one update writes: the column changes and whether a version is added. */
export interface SkillChange {
  patch: SkillPatch;
  bumpVersion: boolean;
  newVersionNote: string | null;
}

export const SKILL_LIMITS = { nameMax: 64, descriptionMax: 300, bodyMax: 20_000, noteMax: 120 } as const;
export const SKILL_NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
export const INITIAL_VERSION_NOTE = 'Initial version';

export function restoreNote(version: number): string {
  return `Restored from v${version}`;
}

/**
 * Decide what an edit changes. Only the known fields are copied, so nothing
 * else a caller passes can reach the row. The body only counts when it differs.
 * The note arrives trimmed from the edge; a blank one is stored as null.
 */
export function planSkillUpdate(current: SkillRecord, input: SkillPatch & { note?: string }): SkillChange {
  const patch: SkillPatch = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.description !== undefined) patch.description = input.description;
  if (input.type !== undefined) patch.type = input.type;
  if (input.enabled !== undefined) patch.enabled = input.enabled;
  // The first enable vets an imported skill for good.
  if (input.enabled === true && !current.vetted) patch.vetted = true;
  const bumpVersion = input.body !== undefined && input.body !== current.body;
  if (bumpVersion) patch.body = input.body;
  return { patch, bumpVersion, newVersionNote: bumpVersion ? input.note || null : null };
}

/**
 * Restoring writes the old body as a NEW version (history is never rewritten).
 * Restoring the body the skill already has changes nothing.
 */
export function planSkillRestore(current: SkillRecord, from: SkillVersionRecord): SkillChange {
  const bumpVersion = from.body !== current.body;
  return {
    patch: bumpVersion ? { body: from.body } : {},
    bumpVersion,
    newVersionNote: bumpVersion ? restoreNote(from.version) : null,
  };
}

/** The name is already used by another skill of the workspace. */
export class SkillNameTakenError extends Error {
  constructor(public readonly skillName: string) {
    super(`Skill name "${skillName}" is already taken`);
    this.name = 'SkillNameTakenError';
  }
}

// ── Import: markdown file → skill fields ─────────────────────────────────────

const SKILL_TYPES: readonly SkillType[] = ['rubric', 'convention', 'security', 'custom'];

export interface ParsedSkillMarkdown {
  name: string;
  description: string;
  type: SkillType;
  body: string;
  warnings: SkillImportWarning[];
}

/** Where an import-by-URL reads from, and how to unpack what comes back. */
export interface SkillUrlTarget {
  url: string;
  /** `zip` when the path ends in .zip; anything else is read as markdown/text. */
  kind: 'md' | 'zip';
}

/**
 * Check a pasted URL and point it at raw content. Only http(s), never with
 * credentials in it (they would end up in logs and in the fetch). A GitHub
 * file page (`/blob/`) becomes its raw.githubusercontent.com file and a gist
 * page its raw text, so the link from the browser's address bar just works.
 * Null when the URL cannot be imported.
 */
export function resolveSkillUrl(raw: string): SkillUrlTarget | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password) return null;

  const parts = u.pathname.split('/').filter(Boolean);
  if (u.hostname === 'github.com' && parts.length >= 5 && parts[2] === 'blob') {
    const [owner, repo, , ...rest] = parts;
    u = new URL(`https://raw.githubusercontent.com/${owner}/${repo}/${rest.join('/')}`);
  } else if (u.hostname === 'gist.github.com' && parts.length === 2) {
    u = new URL(`https://gist.githubusercontent.com/${parts[0]}/${parts[1]}/raw`);
  }
  return { url: u.toString(), kind: /\.zip$/i.test(u.pathname) ? 'zip' : 'md' };
}

/** Lowercase, runs of non `[a-z0-9]` become one dash, no dash at the edges, at most 64 chars. */
export function slugifySkillName(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SKILL_LIMITS.nameMax)
    .replace(/-+$/, '');
}

function unquote(v: string): string {
  const t = v.trim();
  if (t.length >= 2 && (t[0] === '"' || t[0] === "'") && t[t.length - 1] === t[0]) return t.slice(1, -1);
  return t;
}

/**
 * Characters that render as nothing but still reach the model's prompt: soft hyphen, zero-width and
 * joiner characters, bidi embeddings/overrides/isolates, word joiners, a BOM past the start, tag characters.
 */
const HIDDEN_CHARACTERS = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]|[\u{E0000}-\u{E007F}]/u;

/** Turn an imported markdown file into skill fields; problems come back as warning codes. */
export function parseSkillMarkdown(text: string): ParsedSkillMarkdown {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const warnings: SkillImportWarning[] = [];
  let name = '';
  let description = '';
  let type: SkillType = 'custom';
  let body: string;
  let broken = false;
  let nameGiven = false;

  if (lines[0]?.trim() !== '---') {
    body = lines.join('\n');
  } else {
    const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
    if (end === -1) {
      broken = true;
      body = lines.slice(1).join('\n');
    } else {
      body = lines.slice(end + 1).join('\n');
      const fields: Record<string, string> = {};
      for (const l of lines.slice(1, end)) {
        if (l.trim() === '') continue;
        const m = /^([A-Za-z_][\w-]*)\s*:(.*)$/.exec(l);
        if (!m) {
          broken = true;
          break;
        }
        fields[m[1]!.toLowerCase()] = unquote(m[2]!);
      }
      if (!broken) {
        name = fields.name ?? '';
        description = fields.description ?? '';
        nameGiven = name !== '';
        const t = fields.type;
        if (t !== undefined && t !== '') {
          if ((SKILL_TYPES as readonly string[]).includes(t)) type = t as SkillType;
          else warnings.push('type_unknown');
        }
      }
    }
  }

  if (broken) {
    name = '';
    description = '';
    type = 'custom';
    nameGiven = false;
  }

  if (broken) {
    warnings.unshift('name_missing');
  } else if (nameGiven && SKILL_NAME_PATTERN.test(name) && name.length <= SKILL_LIMITS.nameMax) {
    // the given name is usable as is
  } else if (nameGiven && slugifySkillName(name) !== '') {
    name = slugifySkillName(name);
    warnings.unshift('name_adjusted');
  } else {
    const h = body.split('\n').find((l) => /^# /.test(l));
    const slug = h ? slugifySkillName(h.slice(2)) : '';
    if (slug) {
      name = slug;
      warnings.unshift('name_from_heading');
    } else {
      name = '';
      warnings.unshift('name_missing');
    }
  }

  if (broken) warnings.unshift('frontmatter_broken');
  if (description === '') warnings.push('description_missing');
  else if (description.length > SKILL_LIMITS.descriptionMax) warnings.push('description_too_long');
  if (body.length > SKILL_LIMITS.bodyMax) warnings.push('body_too_long');
  if (HIDDEN_CHARACTERS.test(description) || HIDDEN_CHARACTERS.test(body)) warnings.push('hidden_characters');

  return { name, description, type, body, warnings };
}

/** A parsed import plus the archive entries that were not used. */
export type SkillImportDraft = ParsedSkillMarkdown & { ignoredFiles: string[] };

export type SkillEntryPick = { pick: string; ignored: string[] } | { error: 'no_markdown' | 'ambiguous_markdown' };

function isSafeEntry(n: string): boolean {
  if (n.startsWith('/') || n.startsWith('\\') || n.includes('\\') || /(^|\/)\.\.(\/|$)/.test(n)) return false;
  if (n.startsWith('__MACOSX/')) return false;
  if (/^[a-zA-Z]:/.test(n)) return false;
  const parts = n.split('/');
  return parts.length <= 2 && parts.every((p) => p !== '');
}

/** Choose the skill file inside an archive listing; everything else is `ignored`. Names are never trusted. */
export function pickSkillEntry(names: string[]): SkillEntryPick {
  const rest = (pick: string) => ({ pick, ignored: names.filter((n) => n !== pick) });
  const md = names.filter((n) => isSafeEntry(n) && /\.md$/i.test(n));
  const base = (n: string) => n.slice(n.lastIndexOf('/') + 1);
  const isSkill = (n: string) => base(n).toLowerCase() === 'skill.md';

  const rootSkill = md.filter((n) => !n.includes('/') && isSkill(n));
  if (rootSkill.length === 1) return rest(rootSkill[0]!);
  if (rootSkill.length > 1) return { error: 'ambiguous_markdown' };
  const dirSkill = md.filter((n) => n.includes('/') && isSkill(n));
  if (dirSkill.length === 1) return rest(dirSkill[0]!);

  const rootMd = md.filter((n) => !n.includes('/'));
  if (rootMd.length === 1) return rest(rootMd[0]!);
  // A lone markdown file that is not SKILL.md and not at the root is not a candidate; only 2+ are ambiguous.
  if (md.length <= 1) return { error: 'no_markdown' };
  return { error: 'ambiguous_markdown' };
}

// ── Community catalog ────────────────────────────────────────────────────────

/** One curated catalog entry; same shape as the `CommunitySkill` contract. */
export interface CommunitySkillRecord {
  name: string;
  repo: string;
  stars: number;
  lang: string;
  desc: string;
  tags: string[];
  type: SkillType;
  body: string;
}

export interface CommunitySkillFilter {
  q?: string;
  lang?: string;
  tag?: string;
}

/**
 * Narrow the catalog. An empty filter value counts as absent. `q` looks in name,
 * desc, repo and tags; `lang` is an exact match, and `Any` fits every language.
 * Most starred first.
 */
export function filterCommunitySkills(list: readonly CommunitySkillRecord[], f: CommunitySkillFilter): CommunitySkillRecord[] {
  const q = f.q?.trim().toLowerCase();
  const lang = f.lang?.trim().toLowerCase();
  const tag = f.tag?.trim().toLowerCase();
  return list
    .filter((s) => {
      if (q && ![s.name, s.desc, s.repo, ...s.tags].some((t) => t.toLowerCase().includes(q))) return false;
      if (lang && s.lang.toLowerCase() !== lang && s.lang.toLowerCase() !== 'any') return false;
      if (tag && !s.tags.some((t) => t.toLowerCase() === tag)) return false;
      return true;
    })
    .sort((a, b) => b.stars - a.stars);
}
