import type { FastifyInstance } from 'fastify';
import type { Sql } from 'postgres';

const querystring = {
  type: 'object',
  additionalProperties: false,
  properties: { q: { type: 'string', maxLength: 100, default: '' } },
} as const;

/**
 * Sample endpoint for the Module L07 demo of the CI review. The app does not register it.
 * The skill catalogue is public: every column returned here is shown on the landing page.
 */
export function skillCatalogueRoutes(app: FastifyInstance, sql: Sql): void {
  app.get<{ Querystring: { q: string } }>('/public/skills', { schema: { querystring } }, async (request) => {
    // `%` and `_` in the search text are literal characters, not wildcards.
    const pattern = `%${request.query.q.replace(/[\\%_]/g, '\\$&')}%`;
    return sql`select slug, name, description from public_skills where name ilike ${pattern} order by name limit 50`;
  });
}
