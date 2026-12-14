/**
 * Callers found through re-exports, on a small monorepo: the real parser, the
 * real import graph and real Postgres, from files on disk to `decl_file`.
 *
 * A package hands out its symbols through `index.ts` (`export … from './x'`), so
 * the file an importer is linked to is not the file that declares the symbol.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { and, eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import * as t from '../src/db/schema.js';
import type { Container } from '../src/container.js';
import { astGrepCodeParser } from '../src/adapters/astgrep/index.js';
import { DepCruiseGraph } from '../src/adapters/depgraph/index.js';
import { RepoIntelRepository } from '../src/modules/repo-intel/repository.js';
import { runFullIndex } from '../src/modules/repo-intel/pipeline/full.js';
import { runIncremental } from '../src/modules/repo-intel/pipeline/incremental.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const UTILS = 'packages/utils/src';
const APP = 'packages/app/src';

const FILES: Record<string, string> = {
  'packages/utils/package.json': JSON.stringify({ name: '@acme/utils', main: './dist/index.js' }),
  [`${UTILS}/index.ts`]: [
    "export { default as parseType } from './parse-type';",
    "export { slugify } from './strings';",
    "export * from './validation';",
    "export * as errors from './errors';",
  ].join('\n'),
  [`${UTILS}/parse-type.ts`]: 'const parseType = (v: string) => v;\nexport default parseType;\n',
  [`${UTILS}/strings.ts`]: 'export function slugify(s: string) { return s; }\n',
  [`${UTILS}/validation/index.ts`]: "export * from './rules';\n",
  [`${UTILS}/validation/rules.ts`]: 'export const validate = (v: string) => v;\n',
  [`${UTILS}/errors.ts`]: 'export class AppError extends Error {}\n',

  'packages/app/package.json': JSON.stringify({ name: '@acme/app' }),
  [`${APP}/main.ts`]: [
    "import { parseType, slugify, validate, errors } from '@acme/utils';",
    "import { local } from './local';",
    'export function main(list: { slugify(): void }) {',
    "  parseType('a');",
    "  slugify('b');",
    "  validate('c');",
    "  new errors.AppError('d');",
    '  local();',
    '}',
  ].join('\n'),
  [`${APP}/local.ts`]: 'export function local() { return 1; }\n',
  // Imports the package, but none of the names it calls.
  [`${APP}/other.ts`]: [
    "import { parseType } from '@acme/utils';",
    'export function other(list: { validate(): void }) {',
    '  list.validate();',
    '  return parseType;',
    '}',
  ].join('\n'),
};

const EXPECTED_MAIN = {
  parseType: `${UTILS}/parse-type.ts`,
  slugify: `${UTILS}/strings.ts`,
  validate: `${UTILS}/validation/rules.ts`,
  AppError: `${UTILS}/errors.ts`,
  local: `${APP}/local.ts`,
};

d('callers through re-exports (Testcontainers pg)', () => {
  let pg: PgFixture;
  let repo: RepoIntelRepository;
  let root: string;
  let repoId: string;
  let head = 'sha-1';
  let changed: string[] = [];

  const container = {
    git: { currentHead: async () => head, diffNameOnly: async () => changed },
    depgraph: new DepCruiseGraph(),
    tokenizer: { count: (text: string) => Math.ceil(text.length / 4) },
    codeParser: astGrepCodeParser,
  } as unknown as Container;

  async function write(rel: string, text: string): Promise<void> {
    await mkdir(dirname(join(root, rel)), { recursive: true });
    await writeFile(join(root, rel), text);
  }
  async function declFilesOf(fromPath: string): Promise<Record<string, string | null>> {
    const rows = await pg.handle.db
      .select({ name: t.references.toSymbol, decl: t.references.declFile })
      .from(t.references)
      .where(and(eq(t.references.repoId, repoId), eq(t.references.fromPath, fromPath)));
    return Object.fromEntries(rows.map((r) => [r.name, r.decl]));
  }

  beforeAll(async () => {
    pg = await startPg();
    repo = new RepoIntelRepository(pg.handle.db);
    root = await mkdtemp(join(tmpdir(), 'reexports-'));
    for (const [rel, text] of Object.entries(FILES)) await write(rel, text);
    const [ws] = await pg.handle.db.insert(t.workspaces).values({ name: 'reexports' }).returning();
    const [r] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: ws!.id, owner: 'acme', name: 'mono', fullName: 'acme/mono', clonePath: root })
      .returning();
    repoId = r!.id;
  }, 120_000);
  afterAll(async () => {
    await pg?.stop();
    if (root) await rm(root, { recursive: true, force: true });
  });

  it('a full index resolves the call to the declaring file, not to index.ts', async () => {
    const result = await runFullIndex(container, repo, { repoId });

    expect(result.status).toBe('full');
    expect(await declFilesOf(`${APP}/main.ts`)).toEqual(EXPECTED_MAIN);
  }, 60_000);

  it('a method with the name of a re-exported function is not a caller', async () => {
    expect(await declFilesOf(`${APP}/other.ts`)).toEqual({ validate: null });
  });

  it('blast radius of the declaring file lists the caller from the other package', async () => {
    const callers = await repo.getResolvedCallers(repoId, [`${UTILS}/parse-type.ts`], ['parseType']);
    expect(callers.map((c) => c.fromPath)).toEqual([`${APP}/main.ts`]);
  });

  it('an incremental run follows a re-export that moved, with the importer unchanged', async () => {
    await write(`${UTILS}/text.ts`, 'export function slugify(s: string) { return s.trim(); }\n');
    await write(`${UTILS}/index.ts`, FILES[`${UTILS}/index.ts`]!.replace('./strings', './text'));
    head = 'sha-2';
    changed = [`${UTILS}/index.ts`, `${UTILS}/text.ts`];

    const result = await runIncremental(container, repo, { repoId });

    expect(result.reason).toBe('incremental');
    expect(await declFilesOf(`${APP}/main.ts`)).toEqual({
      ...EXPECTED_MAIN,
      slugify: `${UTILS}/text.ts`,
    });
  }, 60_000);
});
