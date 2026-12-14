/**
 * `RepoIntelRepository.resolveReferences` on real Postgres.
 *
 * The indexer calls it right after bulk-inserting the rows, i.e. usually before
 * autovacuum has collected statistics for them. The planner then assumes a
 * handful of rows, so the query must not have a plan that is quadratic in the
 * number of resolved references: on strapi/strapi (~16,000) that cost 18-29 s.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import * as t from '../src/db/schema.js';
import { RepoIntelRepository } from '../src/modules/repo-intel/repository.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

d('RepoIntelRepository.resolveReferences', () => {
  let pg: PgFixture;
  let repo: RepoIntelRepository;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    repo = new RepoIntelRepository(pg.handle.db);
    const [ws] = await pg.handle.db.insert(t.workspaces).values({ name: 'resolve' }).returning();
    workspaceId = ws!.id;
    // Keep the tables without statistics, as they are straight after the insert.
    for (const table of ['symbols', 'references', 'file_edges']) {
      await pg.handle.db.execute(
        sql`ALTER TABLE ${sql.identifier(table)} SET (autovacuum_enabled = false)`,
      );
    }
  });
  afterAll(async () => {
    await pg?.stop();
  });

  async function addRepo(name: string): Promise<string> {
    const [r] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    return r!.id;
  }
  const symbol = (repoId: string, path: string, name: string, exported = true) => ({
    repoId, path, name, kind: 'function', line: 1, endLine: 1, exported, signature: null, contentHash: 'h',
  });
  const reference = (repoId: string, toSymbol: string, line: number) => ({
    repoId, fromPath: 'src/app.ts', toSymbol, line, contentHash: 'h',
  });

  it('resolves a reference only when exactly one imported file exports the name', async () => {
    const repoId = await addRepo('semantics');
    await repo.insertSymbols([
      symbol(repoId, 'src/a.ts', 'one'),
      symbol(repoId, 'src/a.ts', 'both'),
      symbol(repoId, 'src/b.ts', 'both'),
      symbol(repoId, 'src/a.ts', 'hidden', false),
      symbol(repoId, 'src/not-imported.ts', 'elsewhere'),
      // The same name twice in one file (overloads) is still one file.
      symbol(repoId, 'src/b.ts', 'overloaded'),
      { ...symbol(repoId, 'src/b.ts', 'overloaded'), line: 2 },
    ]);
    const names = ['one', 'both', 'hidden', 'elsewhere', 'overloaded'];
    await repo.insertReferences(names.map((n, i) => reference(repoId, n, i + 1)));
    await repo.replaceEdges(repoId, [
      { fromFile: 'src/app.ts', toFile: 'src/a.ts' },
      { fromFile: 'src/app.ts', toFile: 'src/b.ts' },
    ]);

    await repo.resolveReferences(repoId, { reset: false });

    const rows = await pg.handle.db
      .select({ name: t.references.toSymbol, decl: t.references.declFile })
      .from(t.references)
      .where(eq(t.references.repoId, repoId));
    expect(Object.fromEntries(rows.map((r) => [r.name, r.decl]))).toEqual({
      one: 'src/a.ts',
      both: null,
      hidden: null,
      elsewhere: null,
      overloaded: 'src/b.ts',
    });
  });

  it('adds the calls found through re-exports under the same rule: one exported declaration', async () => {
    const repoId = await addRepo('calls');
    await repo.insertSymbols([
      symbol(repoId, 'src/a.ts', 'direct'),
      symbol(repoId, 'src/a.ts', 'contested'),
      symbol(repoId, 'lib/x.ts', 'direct'),
      symbol(repoId, 'lib/x.ts', 'contested'),
      symbol(repoId, 'lib/x.ts', 'found'),
      symbol(repoId, 'lib/x.ts', 'hidden', false),
      { ...symbol(repoId, 'lib/x.ts', 'method'), kind: 'method' },
    ]);
    const names = ['direct', 'contested', 'found', 'hidden', 'method'];
    await repo.insertReferences([
      ...names.map((n, i) => reference(repoId, n, i + 1)),
      reference(repoId, 'found', 99), // the same name on a line the calls do not list
    ]);
    await repo.replaceEdges(repoId, [{ fromFile: 'src/app.ts', toFile: 'src/a.ts' }]);

    await repo.resolveReferences(repoId, {
      reset: false,
      calls: names
        .map((toSymbol, i) => ({ fromPath: 'src/app.ts', toSymbol, line: i + 1, declFile: 'lib/x.ts' }))
        .filter((c) => c.toSymbol !== 'direct'),
    });

    const rows = await pg.handle.db
      .select({ name: t.references.toSymbol, line: t.references.line, decl: t.references.declFile })
      .from(t.references)
      .where(eq(t.references.repoId, repoId))
      .orderBy(t.references.line);
    expect(rows.map((r) => [r.name, r.line, r.decl])).toEqual([
      ['direct', 1, 'src/a.ts'],
      ['contested', 2, null],
      ['found', 3, 'lib/x.ts'],
      ['hidden', 4, null],
      ['method', 5, null],
      ['found', 99, null],
    ]);
  });

  it('stays fast for 16,000 resolved references without table statistics', async () => {
    const repoId = await addRepo('large');
    const files = Array.from({ length: 2_000 }, (_, i) => i);
    await repo.insertSymbols(files.map((i) => symbol(repoId, `src/lib${i}.ts`, `fn${i}`)));
    await repo.insertReferences(
      files.flatMap((i) =>
        Array.from({ length: 8 }, (_, line) => ({
          repoId, fromPath: `src/app${i}.ts`, toSymbol: `fn${i}`, line, contentHash: 'h',
        })),
      ),
    );
    await repo.replaceEdges(
      repoId,
      files.map((i) => ({ fromFile: `src/app${i}.ts`, toFile: `src/lib${i}.ts` })),
    );

    const startedAt = Date.now();
    await repo.resolveReferences(repoId, { reset: false });
    const elapsedMs = Date.now() - startedAt;

    const resolved = await pg.handle.db.$count(
      t.references,
      and(eq(t.references.repoId, repoId), isNotNull(t.references.declFile)),
    );
    expect(resolved).toBe(16_000);
    // Linear: well under 1 s. Quadratic: tens of seconds.
    expect(elapsedMs).toBeLessThan(5_000);
  }, 120_000);
});
