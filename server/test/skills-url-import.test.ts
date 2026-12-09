/**
 * Import a skill by URL: the URL rule (domain) and the use case (service with a
 * fake fetcher). The HTTP adapter has its own test: url-fetcher.test.ts.
 */
import { describe, it, expect } from 'vitest';
import { SkillsService } from '../src/modules/skills/service.js';
import { resolveSkillUrl } from '../src/modules/skills/domain.js';
import type { SkillsRepo } from '../src/modules/skills/ports.js';
import type { UrlFetcher, UrlFetchResult } from '../src/platform/ports.js';
import { ValidationError } from '../src/platform/errors.js';
import { buildZip } from './helpers/zip-builder.js';

describe('resolveSkillUrl', () => {
  it('keeps a plain http(s) URL and reads the kind from the path', () => {
    expect(resolveSkillUrl('https://example.com/skills/edge-cases.md')).toEqual({
      url: 'https://example.com/skills/edge-cases.md',
      kind: 'md',
    });
    expect(resolveSkillUrl('http://127.0.0.1:8080/pack/Skill.ZIP')).toEqual({
      url: 'http://127.0.0.1:8080/pack/Skill.ZIP',
      kind: 'zip',
    });
    expect(resolveSkillUrl('  https://example.com/raw/skill.txt  ')?.kind).toBe('md');
  });

  it('turns a GitHub file page into its raw file', () => {
    expect(resolveSkillUrl('https://github.com/acme/skills/blob/main/review/edge-cases.md')).toEqual({
      url: 'https://raw.githubusercontent.com/acme/skills/main/review/edge-cases.md',
      kind: 'md',
    });
  });

  it('turns a gist page into its raw text', () => {
    expect(resolveSkillUrl('https://gist.github.com/someone/0123abcd')).toEqual({
      url: 'https://gist.githubusercontent.com/someone/0123abcd/raw',
      kind: 'md',
    });
  });

  it.each([
    ['not a URL', 'edge-cases.md'],
    ['a file URL', 'file:///etc/passwd'],
    ['an ftp URL', 'ftp://example.com/skill.md'],
    ['a javascript URL', 'javascript:alert(1)'],
    ['credentials in the URL', 'https://user:secret@example.com/skill.md'],
    ['an empty string', '   '],
  ])('rejects %s', (_label, raw) => {
    expect(resolveSkillUrl(raw)).toBeNull();
  });
});

/** Only the fetcher matters here; the repo is never called by a preview. */
const noRepo = new Proxy({} as SkillsRepo, {
  get() {
    throw new Error('preview must not touch the repository');
  },
});

function serviceWith(result: UrlFetchResult) {
  const calls: { url: string; maxBytes: number; timeoutMs: number }[] = [];
  const urlFetcher: UrlFetcher = {
    async fetch(url, opts) {
      calls.push({ url, ...opts });
      return result;
    },
  };
  return { service: new SkillsService({ skills: noRepo, urlFetcher }), calls };
}

const md = '---\nname: edge-cases\ndescription: Edge case rubric\ntype: rubric\n---\n# Body\n';
const ok = (body: string | Buffer, contentType: string | null = 'text/plain; charset=utf-8'): UrlFetchResult => ({
  ok: true,
  bytes: Buffer.from(body),
  contentType,
});

async function reasonOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(ValidationError);
    expect((e as ValidationError).message).toBe('Import failed');
    return ((e as ValidationError).details as { reason: string }).reason;
  }
  throw new Error('expected failure');
}

describe('SkillsService.previewImportFromUrl', () => {
  it('fetches the resolved URL with the import limits and parses markdown', async () => {
    const { service, calls } = serviceWith(ok(md));
    const d = await service.previewImportFromUrl('https://github.com/acme/skills/blob/main/edge-cases.md');
    expect(calls).toEqual([
      { url: 'https://raw.githubusercontent.com/acme/skills/main/edge-cases.md', maxBytes: 1_048_576, timeoutMs: 10_000 },
    ]);
    expect(d).toMatchObject({ name: 'edge-cases', description: 'Edge case rubric', type: 'rubric', ignoredFiles: [] });
    expect(d.body).toContain('# Body');
  });

  it('treats plain text without frontmatter as a skill body', async () => {
    const { service } = serviceWith(ok('# Size guard\nWarn when a PR is too large.\n'));
    const d = await service.previewImportFromUrl('https://example.com/raw');
    expect(d.body).toContain('Warn when a PR is too large.');
  });

  it('unpacks a zip, by extension or by content type', async () => {
    const zip = buildZip([{ name: 'SKILL.md', data: md }, { name: 'notes.txt', data: 'x' }]);
    const byExt = await serviceWith(ok(zip, 'application/octet-stream')).service.previewImportFromUrl('https://x.dev/s.zip');
    expect(byExt).toMatchObject({ name: 'edge-cases', ignoredFiles: ['notes.txt'] });
    const byType = await serviceWith(ok(zip, 'application/zip')).service.previewImportFromUrl('https://x.dev/download?id=1');
    expect(byType.name).toBe('edge-cases');
  });

  it('rejects a URL it will not fetch, without fetching', async () => {
    const { service, calls } = serviceWith(ok(md));
    expect(await reasonOf(service.previewImportFromUrl('file:///etc/passwd'))).toBe('invalid_url');
    expect(calls).toEqual([]);
  });

  it('rejects an HTML page (the user pasted a web page, not the file)', async () => {
    const { service } = serviceWith(ok('<!doctype html><html></html>', 'text/html; charset=utf-8'));
    expect(await reasonOf(service.previewImportFromUrl('https://example.com/skill.md'))).toBe('html_page');
  });

  it.each([
    [{ ok: false, reason: 'too_large' } as const, 'too_large'],
    [{ ok: false, reason: 'http_error', status: 404 } as const, 'fetch_failed'],
    [{ ok: false, reason: 'network' } as const, 'fetch_failed'],
    [{ ok: false, reason: 'timeout' } as const, 'fetch_failed'],
  ])('maps a fetch failure %j to %s', async (result, reason) => {
    expect(await reasonOf(serviceWith(result).service.previewImportFromUrl('https://example.com/s.md'))).toBe(reason);
  });

  it('applies the file checks to the downloaded bytes', async () => {
    expect(await reasonOf(serviceWith(ok('')).service.previewImportFromUrl('https://x.dev/s.md'))).toBe('empty');
    expect(
      await reasonOf(serviceWith(ok(Buffer.from([0xff, 0xfe, 0x41]))).service.previewImportFromUrl('https://x.dev/s.md')),
    ).toBe('not_utf8');
  });
});
