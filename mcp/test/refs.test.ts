import { describe, expect, it } from 'vitest';
import { ApiClient } from '../src/api/client.js';
import { parseRepo, RefError, RefResolver } from '../src/refs.js';
import { fakeApi, type FakeRoute } from './helpers/fake-api.js';

const REPO_ID = '22222222-2222-4222-8222-222222222222';
const PR_ID = '33333333-3333-4333-8333-333333333333';

function setup(routes: Record<string, FakeRoute>) {
  const api = fakeApi(routes);
  return { api, refs: new RefResolver(new ApiClient({ apiUrl: 'http://127.0.0.1:3001', fetch: api.fetch })) };
}

const REPOS: FakeRoute = { json: [{ id: REPO_ID, owner: 'Donetello', name: 'pomrok', full_name: 'Donetello/pomrok' }] };

describe('parseRepo', () => {
  it('accepts owner/name', () => {
    expect(parseRepo('Donetello/pomrok')).toEqual({ owner: 'Donetello', name: 'pomrok' });
  });

  it.each(['pomrok', 'a/b/c', '../x', 'a/..', 'https://github.com/a/b', 'a/b#1', '', 'x'.repeat(10_000)])(
    'rejects %j',
    (input) => {
      expect(parseRepo(input)).toBeNull();
    },
  );
});

describe('RefResolver', () => {
  it('resolves a repo case-insensitively with only GET /repos and memoises it', async () => {
    const { api, refs } = setup({ 'GET /repos': REPOS });
    const first = await refs.resolveRepo('DONETELLO/POMROK');
    const second = await refs.resolveRepo('DONETELLO/POMROK');
    expect(first).toEqual({ repoId: REPO_ID, label: 'Donetello/pomrok' });
    expect(second).toEqual(first);
    expect(api.log()).toEqual(['GET /repos']);
  });

  it('lists known repositories for an unknown one', async () => {
    const { refs } = setup({ 'GET /repos': REPOS });
    const err = await refs.resolveRepo('acme/none').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RefError);
    expect((err as RefError).message).toContain('Known repositories: Donetello/pomrok');
    expect((err as RefError).message).toContain('DevDigest UI');
  });

  it('rejects a malformed repo with the example', async () => {
    const { api, refs } = setup({});
    await expect(refs.resolveRepo('pomrok')).rejects.toThrow('repo must be "owner/name", e.g. "Donetello/pomrok"; got "pomrok".');
    expect(api.calls).toHaveLength(0);
  });

  it('resolves a PR number to its id', async () => {
    const { refs } = setup({ [`GET /repos/${REPO_ID}/pulls`]: { json: [{ id: PR_ID, number: 14, title: 't' }] } });
    expect(await refs.resolvePull(REPO_ID, 'Donetello/pomrok', 14)).toEqual({ prId: PR_ID, label: 'Donetello/pomrok#14' });
  });

  it('lookupPull resolves with only GET /repos/:id/pulls/:number and memoises', async () => {
    const { api, refs } = setup({ [`GET /repos/${REPO_ID}/pulls/14`]: { json: { id: PR_ID, number: 14 } } });
    const first = await refs.lookupPull(REPO_ID, 'Donetello/pomrok', 14);
    const second = await refs.lookupPull(REPO_ID, 'Donetello/pomrok', 14);
    expect(first).toEqual({ prId: PR_ID, label: 'Donetello/pomrok#14' });
    expect(second).toEqual(first);
    expect(api.log()).toEqual([`GET /repos/${REPO_ID}/pulls/14`]);
  });

  it('lookupPull turns a 404 into a RefError with the next step', async () => {
    const { refs } = setup({});
    const err = await refs.lookupPull(REPO_ID, 'Donetello/pomrok', 14).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RefError);
    expect((err as RefError).message).toContain('not known to DevDigest');
    expect((err as RefError).message).toContain('get_blast_radius again');
  });

  it('lookupPull lets other API errors through', async () => {
    const { refs } = setup({ [`GET /repos/${REPO_ID}/pulls/14`]: { status: 500, json: { error: { code: 'x', message: 'x' } } } });
    await expect(refs.lookupPull(REPO_ID, 'Donetello/pomrok', 14)).rejects.toMatchObject({ kind: 'server_error' });
  });

  it.each([
    ['missing', [{ id: PR_ID, number: 1, title: 't' }]],
    ['id null', [{ id: null, number: 14, title: 't' }]],
  ])('reports PR not found when %s', async (_name, pulls) => {
    const { refs } = setup({ [`GET /repos/${REPO_ID}/pulls`]: { json: pulls } });
    await expect(refs.resolvePull(REPO_ID, 'Donetello/pomrok', 14)).rejects.toThrow(/PR #14 not found in Donetello\/pomrok\..*check the number/);
  });
});
