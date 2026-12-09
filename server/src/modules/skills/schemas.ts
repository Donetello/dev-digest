/**
 * Skills — request schemas and DTO mappers (presentation ring).
 * Bodies are derived from the shared `CreateSkillInput` contract (the shape the
 * client sends), with the domain's limits added on top.
 */
import { z } from 'zod';
import {
  CreateSkillInput,
  ImportSkillFileInput,
  ImportSkillUrlInput,
  ImportedSkillSource,
  type CommunitySkill,
  type Skill,
  type SkillImportPreview,
  type SkillDetail,
  type SkillListItem,
  type SkillVersion,
  type SkillVersionDetail,
} from '@devdigest/shared';
import {
  SKILL_LIMITS,
  SKILL_NAME_PATTERN,
  type CommunitySkillRecord,
  type SkillImportDraft,
  type SkillRecord,
  type SkillVersionRecord,
  type SkillVersionSummary,
  type SkillWithUsage,
} from './domain.js';

const Name = z
  .string()
  .max(SKILL_LIMITS.nameMax)
  .regex(SKILL_NAME_PATTERN, 'Use lowercase letters, digits and dashes');
const NO_NUL = (s: string) => !s.includes('\u0000');
const NO_NUL_MESSAGE = 'Must not contain a NUL character';
const Description = z.string().trim().min(1).max(SKILL_LIMITS.descriptionMax).refine(NO_NUL, NO_NUL_MESSAGE);
const Body = z
  .string()
  .max(SKILL_LIMITS.bodyMax)
  .refine((s) => s.trim().length > 0, 'Body must not be empty')
  .refine(NO_NUL, NO_NUL_MESSAGE);
const Note = z.string().trim().max(SKILL_LIMITS.noteMax);

/** 1 MB of bytes is at most 1_398_104 base64 chars. */
const MAX_BASE64_LENGTH = 1_398_104;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/** POST /skills/import/preview: a file as base64, strictly validated (Buffer.from skips bad characters). */
export const ImportSkillFileBody = ImportSkillFileInput.extend({
  file_name: z.string().min(1).max(255),
  content_base64: z
    .string()
    .max(MAX_BASE64_LENGTH)
    .refine((s) => s.length % 4 === 0 && BASE64.test(s), 'Must be base64'),
});
export type ImportSkillFileBody = z.infer<typeof ImportSkillFileBody>;

/** POST /skills/import/url: the pasted link; whether it can be fetched is the service's call. */
export const ImportSkillUrlBody = ImportSkillUrlInput.extend({
  url: z.string().trim().min(1).max(2048),
});
export type ImportSkillUrlBody = z.infer<typeof ImportSkillUrlBody>;

const SkillFields = CreateSkillInput.extend({
  name: Name,
  description: Description,
  body: Body,
  note: Note.optional(),
});

/** POST: the editable fields plus an optional import source. */
export const CreateSkillBody = SkillFields.extend({ source: ImportedSkillSource.optional() });
export type CreateSkillBody = z.infer<typeof CreateSkillBody>;

/** PATCH: the same fields, all optional, and never a `source`. */
export const UpdateSkillBody = SkillFields.partial();
export type UpdateSkillBody = z.infer<typeof UpdateSkillBody>;

export function toSkillDto(s: SkillRecord): Skill {
  return {
    id: s.id,
    name: s.name,
    description: s.description,
    type: s.type,
    source: s.source,
    body: s.body,
    enabled: s.enabled,
    needs_vetting: !s.vetted,
    version: s.version,
    evidence_files: null,
  };
}

export function toSkillListItemDto(s: SkillWithUsage): SkillListItem {
  // pull/accept rates need findings attributed to skills (milestone M5).
  return { ...toSkillDto(s), agent_count: s.agentCount, pull_rate: null, accept_rate: null };
}

export function toSkillDetailDto(s: SkillRecord, agents: { id: string; name: string }[]): SkillDetail {
  return { ...toSkillDto(s), agents };
}

export function toSkillVersionDto(v: SkillVersionSummary, current: number): SkillVersion {
  return { version: v.version, note: v.note, created_at: v.createdAt.toISOString(), is_current: v.version === current };
}

export function toSkillVersionDetailDto(v: SkillVersionRecord, current: number): SkillVersionDetail {
  return { ...toSkillVersionDto(v, current), body: v.body };
}

export function toSkillImportPreviewDto(d: SkillImportDraft): SkillImportPreview {
  return {
    name: d.name,
    description: d.description,
    type: d.type,
    body: d.body,
    warnings: d.warnings,
    ignored_files: d.ignoredFiles,
  };
}

/** GET /skills/community: every filter is optional; an empty string means "no filter". */
export const CommunitySkillsQuery = z.object({
  q: z.string().max(100).optional(),
  lang: z.string().max(100).optional(),
  tag: z.string().max(100).optional(),
});
export type CommunitySkillsQuery = z.infer<typeof CommunitySkillsQuery>;

export function toCommunitySkillDto(s: CommunitySkillRecord): CommunitySkill {
  return { name: s.name, repo: s.repo, stars: s.stars, lang: s.lang, desc: s.desc, tags: s.tags, type: s.type, body: s.body };
}
