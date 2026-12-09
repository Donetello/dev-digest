import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';
import { buildZip } from './helpers/zip-builder.js';
import type { UrlFetcher } from '../src/platform/ports.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) console.warn('[skills-import] Docker not available - skipping integration tests.');

const md = '---\nname: edge-cases\ndescription: Edge case rubric\ntype: rubric\n---\n# Body\n';
const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64');

d('POST /skills/import/preview', () => {
  let pg: PgFixture;
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    app = await buildApp({ config, db: pg.handle.db, overrides: { git: new MockGitClient(), github: new MockGitHubClient() } });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  const preview = (payload: object) => app.inject({ method: 'POST', url: '/skills/import/preview', payload });
  const count = async () => (await app.inject({ method: 'GET', url: '/skills' })).json().length as number;

  it('returns the fields of a .md file and stores nothing', async () => {
    const before = await count();
    const res = await preview({ file_name: 'SKILL.md', content_base64: b64(md) });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      name: 'edge-cases',
      description: 'Edge case rubric',
      type: 'rubric',
      body: '# Body\n',
      warnings: [],
      ignored_files: [],
    });
    expect(await count()).toBe(before);
  });

  it('lists the other files of a zip in ignored_files', async () => {
    const zip = buildZip([
      { name: 'SKILL.md', data: md },
      { name: 'scripts/run.sh', data: 'echo' },
      { name: 'bin/tool.exe', data: 'x' },
    ]);
    const res = await preview({ file_name: 'skill.zip', content_base64: b64(zip) });
    expect(res.statusCode).toBe(200);
    expect(res.json().ignored_files).toEqual(['bin/tool.exe', 'scripts/run.sh']);
  });

  it('accepts a 1 MB file (no 413 from the global body limit)', async () => {
    const big = `---\nname: big\ndescription: d\n---\n${'a'.repeat(1_000_000)}`;
    const res = await preview({ file_name: 'big.md', content_base64: b64(big) });
    expect(res.statusCode).toBe(200);
    expect(res.json().warnings).toContain('body_too_long');
  });

  it('answers a domain failure with a reason code', async () => {
    const res = await preview({ file_name: 'a.txt', content_base64: b64('hello') });
    expect(res.statusCode).toBe(422);
    expect(res.json().error).toMatchObject({ code: 'validation_error', details: { reason: 'unsupported_type' } });
    const big = await preview({ file_name: 'a.md', content_base64: b64(Buffer.alloc(1_048_577, 97)) });
    expect(big.statusCode).toBe(422);
    expect(big.json().error.details).toEqual({ reason: 'too_large' });
  });

  it.each([
    ['invalid base64', { file_name: 'a.md', content_base64: 'not base64 !!' }],
    ['base64 with a bad length', { file_name: 'a.md', content_base64: 'abc' }],
    ['an empty file_name', { file_name: '', content_base64: b64('x') }],
    ['a file_name over 255 chars', { file_name: `${'a'.repeat(256)}.md`, content_base64: b64('x') }],
  ])('%s is 422 before the handler', async (_l, payload) => {
    const res = await preview(payload);
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('validation_error');
    expect(res.json().error.details?.reason).toBeUndefined();
  });

  it('an empty payload decodes to an empty file', async () => {
    const res = await preview({ file_name: 'a.md', content_base64: '' });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.details).toEqual({ reason: 'empty' });
  });
});

d('GET /skills/community', () => {
  let pg: PgFixture;
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    app = await buildApp({ config, db: pg.handle.db, overrides: { git: new MockGitClient(), github: new MockGitHubClient() } });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('?tag=performance returns 2 records with a body', async () => {
    const res = await app.inject({ method: 'GET', url: '/skills/community?tag=performance' });
    expect(res.statusCode).toBe(200);
    const list = res.json() as { name: string; body: string; tags: string[]; type: string }[];
    expect(list).toHaveLength(2);
    for (const s of list) {
      expect(typeof s.body).toBe('string');
      expect(s.body.length).toBeGreaterThan(0);
      expect(s.tags).toContain('performance');
    }
  });

  it('empty query params mean no filter; no params returns all 6', async () => {
    const a = await app.inject({ method: 'GET', url: '/skills/community?q=&lang=' });
    expect(a.json()).toHaveLength(6);
    const b = await app.inject({ method: 'GET', url: '/skills/community' });
    expect(b.json()).toHaveLength(6);
  });

  it('a query param over 100 chars is 422', async () => {
    const res = await app.inject({ method: 'GET', url: `/skills/community?q=${'a'.repeat(101)}` });
    expect(res.statusCode).toBe(422);
  });
});

d('POST /skills/import/url', () => {
  let pg: PgFixture;
  let app: Awaited<ReturnType<typeof buildApp>>;
  const fetched: string[] = [];
  const urlFetcher: UrlFetcher = {
    async fetch(url) {
      fetched.push(url);
      if (url.endsWith('/missing.md')) return { ok: false, reason: 'http_error', status: 404 };
      const text = `---\nname: url-skill\ndescription: From a URL\ntype: custom\n---\n# Body\n`;
      return { ok: true, bytes: Buffer.from(text), contentType: 'text/plain' };
    },
  };

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    app = await buildApp({
      config,
      db: pg.handle.db,
      overrides: { git: new MockGitClient(), github: new MockGitHubClient(), urlFetcher },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  const importUrl = (payload: object) => app.inject({ method: 'POST', url: '/skills/import/url', payload });

  it('returns the fields at the URL and stores nothing; a GitHub page is read raw', async () => {
    const before = (await app.inject({ method: 'GET', url: '/skills' })).json().length as number;
    const res = await importUrl({ url: 'https://github.com/acme/skills/blob/main/url-skill.md' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ name: 'url-skill', description: 'From a URL', type: 'custom', ignored_files: [] });
    expect(fetched.at(-1)).toBe('https://raw.githubusercontent.com/acme/skills/main/url-skill.md');
    expect((await app.inject({ method: 'GET', url: '/skills' })).json()).toHaveLength(before);
  });

  it('answers a bad URL and a failed download with reason codes', async () => {
    const bad = await importUrl({ url: 'file:///etc/passwd' });
    expect(bad.statusCode).toBe(422);
    expect(bad.json().error).toMatchObject({ code: 'validation_error', details: { reason: 'invalid_url' } });
    const missing = await importUrl({ url: 'https://example.com/missing.md' });
    expect(missing.statusCode).toBe(422);
    expect(missing.json().error.details).toEqual({ reason: 'fetch_failed' });
  });

  it('an empty or missing url is 422 before the handler', async () => {
    for (const payload of [{}, { url: '' }, { url: '   ' }]) {
      const res = await importUrl(payload);
      expect(res.statusCode).toBe(422);
      expect(res.json().error.details?.reason).toBeUndefined();
    }
  });

  it('a skill created from it keeps source imported_url and needs vetting', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/skills',
      payload: { name: 'url-skill', description: 'From a URL', type: 'custom', body: '# Body', source: 'imported_url' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ source: 'imported_url', enabled: false, needs_vetting: true });
  });
});
