import { z } from 'zod';

/**
 * Project Context: the repository's own documents (`specs/`, `docs/`,
 * `insights/`) that the owner attaches to agents and skills, and that every
 * review sends as text. Paths are repository-relative; the server is the only
 * source of the list, a client never invents a path.
 */

export const ContextSource = z.enum(['specs', 'docs', 'insights']);
export type ContextSource = z.infer<typeof ContextSource>;

/** `tokens` is null when the text was not read (too large / unreadable). */
export const ContextDocument = z.object({
  path: z.string(),
  source: ContextSource,
  state: z.enum(['ok', 'too_large', 'unreadable']),
  tokens: z.number().int().nullable(),
  /** How many agents and skills have this document attached. */
  used_by: z.number().int(),
});
export type ContextDocument = z.infer<typeof ContextDocument>;

export const ContextDocumentList = z.object({
  status: z.enum(['ready', 'not_cloned']),
  commit: z.string().nullable(),
  documents: z.array(ContextDocument),
  tokens_total: z.number().int(),
});
export type ContextDocumentList = z.infer<typeof ContextDocumentList>;

export const ContextDocumentDetail = ContextDocument.extend({
  content: z.string().nullable(),
});
export type ContextDocumentDetail = z.infer<typeof ContextDocumentDetail>;

/** A document attached to an agent or a skill; `missing` = no longer in the repository. */
export const AttachedDocument = z.object({
  path: z.string(),
  state: z.enum(['ok', 'missing', 'too_large', 'unreadable']),
  tokens: z.number().int().nullable(),
});
export type AttachedDocument = z.infer<typeof AttachedDocument>;

/** An attached document an agent receives through one or more of its skills. */
export const InheritedDocument = AttachedDocument.extend({
  skills: z.array(z.string()),
});
export type InheritedDocument = z.infer<typeof InheritedDocument>;

export const SkillContext = z.object({
  attached: z.array(AttachedDocument),
  tokens_total: z.number().int(),
});
export type SkillContext = z.infer<typeof SkillContext>;

export const AgentContext = SkillContext.extend({
  inherited: z.array(InheritedDocument),
});
export type AgentContext = z.infer<typeof AgentContext>;

export const MAX_CONTEXT_DOCUMENTS = 100;

/** Replaces the whole attached set of one agent or skill (the order is kept). */
export const SetContextInput = z.object({
  repo_id: z.string().uuid(),
  paths: z
    .array(z.string().min(1))
    .max(MAX_CONTEXT_DOCUMENTS)
    .refine((paths) => new Set(paths).size === paths.length, { message: 'paths must be unique' }),
});
export type SetContextInput = z.infer<typeof SetContextInput>;
