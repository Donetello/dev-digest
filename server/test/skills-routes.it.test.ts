import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) console.warn('[skills-routes] Docker not available — skipping integration tests.');

const body = { name: 'pr-quality-rubric', description: 'Rubric for PR quality', type: 'rubric', body: '# v1' };

d('/skills routes', () => {
  let pg: PgFixture;
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    app = await buildApp({
      config,
      db: pg.handle.db,
      overrides: { git: new MockGitClient(), github: new MockGitHubClient() },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  const create = (payload: object) => app.inject({ method: 'POST', url: '/skills', payload });

  it('POST creates version 1 and GET /skills lists it with usage', async () => {
    const res = await create(body);
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ name: body.name, version: 1, source: 'manual', enabled: true });
    const list = await app.inject({ method: 'GET', url: '/skills' });
    expect(list.json().find((s: { name: string }) => s.name === body.name)).toMatchObject({
      agent_count: 0,
      pull_rate: null,
      accept_rate: null,
    });
  });

  it.each([
    ['a bad name', { ...body, name: 'Bad Name' }],
    ['a blank body', { ...body, name: 'blank', body: '   ' }],
    ['a body over 20000 chars', { ...body, name: 'long', body: 'x'.repeat(20_001) }],
    ['a description over 300 chars', { ...body, name: 'desc', description: 'd'.repeat(301) }],
    ['an empty description', { ...body, name: 'nodesc', description: '' }],
    ['a name over 64 chars', { ...body, name: 'a'.repeat(65) }],
    ['a note over 120 chars', { ...body, name: 'long-note', note: 'n'.repeat(121) }],
  ])('POST with %s is 422 in the validation envelope', async (_label, payload) => {
    const res = await create(payload);
    expect(res.statusCode).toBe(422);
    expect(res.json().error).toMatchObject({ code: 'validation_error' });
  });

  it('POST ignores a client-sent version, defaults to manual and trims the note before its limit', async () => {
    const note = `  ${'n'.repeat(120)}  `;
    const res = await create({ ...body, name: 'sourced', version: 7, note });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ source: 'manual', version: 1, needs_vetting: false });
    const [v1] = (await app.inject({ method: 'GET', url: `/skills/${res.json().id}/versions` })).json();
    expect(v1.note).toBe('n'.repeat(120));
  });

  it('an imported skill is stored disabled and needs vetting until first enabled', async () => {
    const res = await create({ ...body, name: 'imported-one', source: 'imported_file', enabled: true });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ enabled: false, needs_vetting: true, source: 'imported_file' });
    const id = res.json().id;
    const on = await app.inject({ method: 'PATCH', url: `/skills/${id}`, payload: { enabled: true } });
    expect(on.json()).toMatchObject({ enabled: true, needs_vetting: false });
    const off = await app.inject({ method: 'PATCH', url: `/skills/${id}`, payload: { enabled: false } });
    expect(off.json()).toMatchObject({ enabled: false, needs_vetting: false });
  });

  it('PATCH does not change the source', async () => {
    const s = (await create({ ...body, name: 'source-fixed', source: 'imported_file' })).json();
    const res = await app.inject({ method: 'PATCH', url: `/skills/${s.id}`, payload: { source: 'community' } });
    expect(res.statusCode).toBe(200);
    expect(res.json().source).toBe('imported_file');
  });

  it('POST and PATCH reject a NUL byte in description or body with 422', async () => {
    expect((await create({ ...body, name: 'nul-body', body: 'a\u0000b' })).statusCode).toBe(422);
    expect((await create({ ...body, name: 'nul-desc', description: 'a\u0000b' })).statusCode).toBe(422);
    const s = (await create({ ...body, name: 'nul-patch' })).json();
    const res = await app.inject({ method: 'PATCH', url: `/skills/${s.id}`, payload: { body: 'x\u0000y' } });
    expect(res.statusCode).toBe(422);
  });

  it('POST with a non-import source is 422', async () => {
    const res = await create({ ...body, name: 'extracted-one', source: 'extracted' });
    expect(res.statusCode).toBe(422);
    expect(res.json().error).toMatchObject({ code: 'validation_error' });
  });

  it('PATCH to a taken name is 409 on the name field', async () => {
    expect((await create({ ...body, name: 'taken-name' })).statusCode).toBe(201);
    const other = (await create({ ...body, name: 'other-skill' })).json();
    const res = await app.inject({ method: 'PATCH', url: `/skills/${other.id}`, payload: { name: 'taken-name' } });
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toMatchObject({ code: 'conflict', details: { field: 'name' } });
  });

  it('versions: PATCH body adds v2; restore v1 adds v3 with the old body', async () => {
    const s = (await create({ ...body, name: 'versioned' })).json();
    const patched = await app.inject({
      method: 'PATCH',
      url: `/skills/${s.id}`,
      payload: { body: '# v2', note: 'Added Tests dimension' },
    });
    expect(patched.json().version).toBe(2);

    const versions = (await app.inject({ method: 'GET', url: `/skills/${s.id}/versions` })).json();
    expect(versions).toMatchObject([
      { version: 2, note: 'Added Tests dimension', is_current: true },
      { version: 1, note: 'Initial version', is_current: false },
    ]);
    expect(typeof versions[0].created_at).toBe('string');

    const restored = await app.inject({ method: 'POST', url: `/skills/${s.id}/versions/1/restore` });
    expect(restored.statusCode).toBe(200);
    expect(restored.json()).toMatchObject({ version: 3, body: '# v1' });
    const v3 = (await app.inject({ method: 'GET', url: `/skills/${s.id}/versions/3` })).json();
    expect(v3).toMatchObject({ version: 3, body: '# v1', note: 'Restored from v1', is_current: true });
    const v1 = (await app.inject({ method: 'GET', url: `/skills/${s.id}/versions/1` })).json();
    expect(v1).toMatchObject({ version: 1, body: '# v1', is_current: false });

    const again = await app.inject({ method: 'POST', url: `/skills/${s.id}/versions/1/restore` });
    expect(again.json()).toMatchObject({ version: 3 }); // same body: no new version
  });

  it('GET /skills/:id returns the agents using it', async () => {
    const s = (await create({ ...body, name: 'detail' })).json();
    const res = await app.inject({ method: 'GET', url: `/skills/${s.id}` });
    expect(res.json()).toMatchObject({ id: s.id, agents: [] });
  });

  it('DELETE removes the skill', async () => {
    const s = (await create({ ...body, name: 'to-delete' })).json();
    expect((await app.inject({ method: 'DELETE', url: `/skills/${s.id}` })).json()).toEqual({ ok: true });
    expect((await app.inject({ method: 'GET', url: `/skills/${s.id}` })).statusCode).toBe(404);
  });

  it('unknown ids are 404, malformed ones 422', async () => {
    const unknown = '00000000-0000-4000-8000-000000000000';
    expect((await app.inject({ method: 'GET', url: `/skills/${unknown}` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'PATCH', url: `/skills/${unknown}`, payload: { enabled: false } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: `/skills/${unknown}` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `/skills/${unknown}/versions/1/restore` })).statusCode).toBe(404);
    const s = (await create({ ...body, name: 'v-check' })).json();
    expect((await app.inject({ method: 'GET', url: `/skills/${s.id}/versions/9` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/skills/${s.id}/versions/abc` })).statusCode).toBe(422);
    expect((await app.inject({ method: 'GET', url: '/skills/not-a-uuid' })).statusCode).toBe(422);
  });
});
