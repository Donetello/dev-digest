import type { FastifyInstance } from 'fastify';
import type { Sql } from 'postgres';

/**
 * Sample endpoint for the Module L07 demo of the CI review. The app does not register it.
 * The skill catalogue is public: every column returned here is shown on the landing page.
 */
export function skillCatalogueRoutes(app: FastifyInstance, sql: Sql): void {
  app.get<{ Querystring: { q?: string } }>('/public/skills', async (request) => {
    const q = request.query.q ?? '';
    return sql.unsafe(
      `select slug, name, description from public_skills where name ilike '%${q}%' order by name limit 50`,
    );
  });
}
