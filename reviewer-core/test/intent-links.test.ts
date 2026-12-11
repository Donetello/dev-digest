/**
 * Intent layer — reference parsing: closing keywords (ticket numbers) and links
 * to plan/spec documents. Pure string functions; nothing here reads a file or a URL.
 */
import { describe, it, expect } from 'vitest';
import { extractClosingIssueRefs, extractDocLinks, normalizeRepoPath } from '../src/intent/links.js';
import { INTENT_LIMITS } from '../src/intent/limits.js';

const repo = { owner: 'acme', name: 'api' };

describe('extractClosingIssueRefs', () => {
  it('reads closing keywords in any case, with an optional colon, and owner/repo#N of this repo', () => {
    const text = ['Closes #10', 'fixes: #11', 'RESOLVED #12', 'Fixes acme/api#13'].join('\n');
    expect(extractClosingIssueRefs(text, repo)).toEqual([10, 11, 12, 13]);
  });

  it('matches the repository without regard to case', () => {
    expect(extractClosingIssueRefs('Fixes ACME/Api#5', repo)).toEqual([5]);
  });

  it('ignores another repository, a bare #N, and words that merely end in a keyword', () => {
    expect(extractClosingIssueRefs('Fixes other/repo#14', repo)).toEqual([]);
    expect(extractClosingIssueRefs('see #15', repo)).toEqual([]);
    expect(extractClosingIssueRefs('#16', repo)).toEqual([]);
    expect(extractClosingIssueRefs('prefix#17', repo)).toEqual([]);
    expect(extractClosingIssueRefs('unfixes #3', repo)).toEqual([]);
  });

  it('drops duplicates and keeps the order of appearance', () => {
    expect(extractClosingIssueRefs('Closes #10 and later fixes #10, then resolves #4', repo)).toEqual([10, 4]);
  });
});

describe('normalizeRepoPath', () => {
  it('strips ./, the fragment and the query', () => {
    expect(normalizeRepoPath('./docs/a.md#part')).toBe('docs/a.md');
    expect(normalizeRepoPath('docs/a.md?plain=1')).toBe('docs/a.md');
  });

  it('rejects traversal, absolute, backslash, option-like, scheme/drive and non-document paths', () => {
    for (const bad of [
      '../../etc/passwd.md',
      'docs/../../x.md',
      '/abs.md',
      'C:/x.md',
      'C:\\x.md',
      'a\\b.md',
      '-rf.md',
      'docs/-x.md/../y.md',
      'src/index.ts',
      'docs/noextension',
      '',
      'docs/\0x.md',
      'javascript:alert(1).md',
    ]) {
      expect(normalizeRepoPath(bad), bad).toBeNull();
    }
  });

  it('accepts every document extension, in any case', () => {
    for (const ext of ['md', 'mdx', 'markdown', 'txt', 'rst', 'adoc', 'MD']) {
      expect(normalizeRepoPath(`docs/x.${ext}`)).toBe(`docs/x.${ext}`);
    }
  });
});

describe('extractDocLinks', () => {
  it('reads a relative markdown link and a bare path token', () => {
    expect(extractDocLinks('See [plan](specs/x/plan.md) and docs/guide.md for more', repo)).toEqual([
      { kind: 'repo', path: 'specs/x/plan.md' },
      { kind: 'repo', path: 'docs/guide.md' },
    ]);
  });

  it('strips ./ and the fragment', () => {
    expect(extractDocLinks('[a](./docs/a.md#part)', repo)).toEqual([{ kind: 'repo', path: 'docs/a.md' }]);
  });

  it('maps a blob URL of this repository to a repo path and ignores its ref', () => {
    expect(extractDocLinks('https://github.com/acme/api/blob/main/specs/s.md', repo)).toEqual([
      { kind: 'repo', path: 'specs/s.md' },
    ]);
    expect(extractDocLinks('https://github.com/Acme/API/blob/main/specs/s.md?plain=1#L3', repo)).toEqual([
      { kind: 'repo', path: 'specs/s.md' },
    ]);
  });

  it('treats the same blob URL of another repository as external', () => {
    expect(extractDocLinks('https://github.com/acme/api/blob/main/specs/s.md', { owner: 'other', name: 'x' })).toEqual([
      { kind: 'external', ref: 'https://github.com/acme/api/blob/main/specs/s.md' },
    ]);
  });

  it('records an external URL as origin + pathname, without query or fragment', () => {
    expect(extractDocLinks('Spec: https://notion.so/page?token=abc#frag', repo)).toEqual([
      { kind: 'external', ref: 'https://notion.so/page' },
    ]);
    expect(extractDocLinks('[spec](https://notion.so/p?secret=1)', repo)).toEqual([
      { kind: 'external', ref: 'https://notion.so/p' },
    ]);
  });

  it('treats issue and pull URLs of this repository as external, never as documents', () => {
    expect(extractDocLinks('https://github.com/acme/api/issues/7', repo)).toEqual([
      { kind: 'external', ref: 'https://github.com/acme/api/issues/7' },
    ]);
  });

  it('drops unsafe and non-document targets', () => {
    for (const text of [
      '[x](../../etc/passwd.md)',
      '[x](/abs.md)',
      '[x](a\\b.md)',
      '[x](-rf.md)',
      '[x](src/index.ts)',
      'src/index.ts',
      '[x](javascript:alert(1))',
      '[x](mailto:a@b.c)',
      '[x](%2e%2e/%2e%2e/etc/passwd.md)',
    ]) {
      expect(extractDocLinks(text, repo), text).toEqual([]);
    }
  });

  it('deduplicates and keeps the order of appearance', () => {
    const text = '[a](docs/a.md) docs/b.md [again](docs/a.md) https://x.io/p https://x.io/p?z=1';
    expect(extractDocLinks(text, repo)).toEqual([
      { kind: 'repo', path: 'docs/a.md' },
      { kind: 'repo', path: 'docs/b.md' },
      { kind: 'external', ref: 'https://x.io/p' },
    ]);
  });

  it('keeps at most maxExternal external references', () => {
    const text = Array.from({ length: 7 }, (_, i) => `https://site${i}.example/doc`).join(' ');
    const links = extractDocLinks(text, repo);
    expect(links).toHaveLength(INTENT_LIMITS.maxExternal);
    expect(links.every((l) => l.kind === 'external')).toBe(true);
  });

  it('caps an external ref at 200 characters', () => {
    const links = extractDocLinks(`https://x.io/${'a'.repeat(400)}`, repo);
    expect(links).toHaveLength(1);
    expect(links[0]!.kind === 'external' && links[0]!.ref.length).toBe(200);
  });
});
