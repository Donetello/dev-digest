import { pgTable, uuid, text, integer, primaryKey, index } from 'drizzle-orm/pg-core';
import { repos } from './repos';
import { agents } from './agents';
import { skills } from './skills';

/**
 * Project-context documents attached to an agent, per repository, in prompt order.
 * `path` is in no key on purpose: a long path would exceed the btree entry limit.
 */
export const agentContextDocuments = pgTable(
  'agent_context_documents',
  {
    agentId: uuid('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    repoId: uuid('repo_id')
      .notNull()
      .references(() => repos.id, { onDelete: 'cascade' }),
    path: text('path').notNull(),
    order: integer('order').notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.agentId, t.repoId, t.order] }),
    // The PK leads with agent_id; deleting a repository needs its own index.
    byRepo: index('agent_context_documents_repo_idx').on(t.repoId),
  }),
);

/** Project-context documents attached to a skill, per repository, in order. */
export const skillContextDocuments = pgTable(
  'skill_context_documents',
  {
    skillId: uuid('skill_id')
      .notNull()
      .references(() => skills.id, { onDelete: 'cascade' }),
    repoId: uuid('repo_id')
      .notNull()
      .references(() => repos.id, { onDelete: 'cascade' }),
    path: text('path').notNull(),
    order: integer('order').notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.skillId, t.repoId, t.order] }),
    byRepo: index('skill_context_documents_repo_idx').on(t.repoId),
  }),
);
