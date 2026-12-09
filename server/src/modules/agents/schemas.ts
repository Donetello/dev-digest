import { z } from 'zod';
import { Agent } from '@devdigest/shared';

/**
 * The agent payload, declared once. Everything is derived from the shared
 * `Agent` contract (`vendor/shared`), so a field added there reaches the routes
 * without a hand-written copy.
 *
 * `Agent` is the RESPONSE shape (its strings are unconstrained, some fields
 * carry defaults), so the three required strings are re-declared non-empty here.
 * Making a defaulted field optional (`.partial`) means an absent key stays
 * absent: the database defaults apply on create, and an update never resets a
 * field the caller did not send.
 */
const NonEmpty = z.string().min(1);

/** The fields a caller may write (everything except id / version). */
export const AgentWritable = Agent.pick({
  name: true,
  description: true,
  provider: true,
  model: true,
  system_prompt: true,
  output_schema: true,
  strategy: true,
  ci_fail_on: true,
  repo_intel: true,
  enabled: true,
}).extend({ name: NonEmpty, model: NonEmpty, system_prompt: NonEmpty });

/** POST /agents — name, provider, model and system_prompt are required. */
export const CreateAgentBody = AgentWritable.partial({
  description: true,
  output_schema: true,
  strategy: true,
  ci_fail_on: true,
  repo_intel: true,
  enabled: true,
});
export type CreateAgentBody = z.infer<typeof CreateAgentBody>;

/**
 * PUT /agents/:id — any subset of the writable fields, but at least one: an
 * empty patch has nothing to write (it used to reach `UPDATE … SET` with no
 * columns and fail as a 500).
 */
export const UpdateAgentBody = AgentWritable.partial().refine(
  (patch) => Object.values(patch).some((v) => v !== undefined),
  { message: 'Provide at least one field to update' },
);
export type UpdateAgentBody = z.infer<typeof UpdateAgentBody>;

/** Upper bound of one agent's linked skills (set/reorder request). */
const MAX_SKILLS_PER_AGENT = 100;

/**
 * Set the whole ordered set — `links` (with per-agent enabled) or the older
 * `skill_ids` (all enabled) — or link one (`skill_id`).
 */
export const SetSkillsBody = z
  .object({
    links: z
      .array(z.object({ skill_id: z.string().uuid(), enabled: z.boolean().default(true) }))
      .max(MAX_SKILLS_PER_AGENT)
      .optional(),
    skill_ids: z.array(z.string().uuid()).max(MAX_SKILLS_PER_AGENT).optional(),
    skill_id: z.string().uuid().optional(),
    order: z.number().int().optional(),
  })
  .refine((b) => b.links !== undefined || b.skill_ids !== undefined || b.skill_id !== undefined, {
    message: 'Provide links or skill_ids (set/reorder) or skill_id (link one)',
  });
export type SetSkillsBody = z.infer<typeof SetSkillsBody>;
