import { INTENT_LIMITS } from './limits.js';

/**
 * Intent layer — reference parsing. Pure string functions, no I/O: they decide
 * WHICH ticket and WHICH documents a PR points to; the server decides whether
 * and how to read them. Everything fed in here is untrusted author text, so
 * paths are validated hard and URLs are only ever recorded, never followed.
 */

/** Repository coordinates; only `owner` and `name` matter for link parsing. */
export interface RepoRef2 {
  owner: string;
  name: string;
}

export type DocLink = { kind: 'repo'; path: string } | { kind: 'external'; ref: string };

/** Extensions a "plan/spec document" may have. Anything else is code, not a document. */
const DOC_EXTENSIONS = new Set(['md', 'mdx', 'markdown', 'txt', 'rst', 'adoc']);

const MAX_PATH_CHARS = 300;
const MAX_EXTERNAL_REF_CHARS = 200;

// ---- closing keywords -------------------------------------------------------

/** `Closes #12`, `fixes: #12`, `Resolved acme/api#12` — GitHub's closing keywords. */
const CLOSING_REF =
  /(?<![\w])(?:closes?|closed|fix(?:es|ed)?|resolve[sd]?)(?::\s*|\s+)(?:([\w.-]+)\/([\w.-]+))?#(\d{1,9})(?![\w])/gi;

/**
 * Issue numbers of THIS repository that the text closes via a closing keyword,
 * in order of appearance, without duplicates. A bare `#N` is not a ticket.
 */
export function extractClosingIssueRefs(text: string, repo: RepoRef2): number[] {
  const owner = repo.owner.toLowerCase();
  const name = repo.name.toLowerCase();
  const seen = new Set<number>();
  const out: number[] = [];
  for (const m of text.matchAll(CLOSING_REF)) {
    const [, refOwner, refName, digits] = m;
    if (refOwner !== undefined && refName !== undefined) {
      if (refOwner.toLowerCase() !== owner || refName.toLowerCase() !== name) continue;
    }
    const n = Number(digits);
    if (!Number.isSafeInteger(n) || n < 1 || seen.has(n)) continue;
    seen.add(n);
    out.push(n);
  }
  return out;
}

// ---- documents --------------------------------------------------------------

function hasControlChar(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 32 || c === 127) return true;
  }
  return false;
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/**
 * Validates a repo-relative document path taken from untrusted text and returns
 * it in canonical form, or null to reject it: empty, absolute, drive/scheme
 * prefixed, backslashes, control characters, `..` segments, a leading `-`
 * (would look like a git option), or an extension that is not a document.
 * `./`, `?query` and `#fragment` are stripped first.
 */
export function normalizeRepoPath(raw: string): string | null {
  let p = raw.trim();
  const cut = p.search(/[?#]/);
  if (cut >= 0) p = p.slice(0, cut);
  while (p.startsWith('./')) p = p.slice(2);
  if (p === '' || p.length > MAX_PATH_CHARS) return null;
  if (p.includes('\\') || hasControlChar(p)) return null;
  if (p.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(p)) return null;

  const segments = p.split('/');
  if (segments.some((s) => s === '' || s === '..')) return null;
  const clean = segments.filter((s) => s !== '.');
  const path = clean.join('/');
  if (path === '' || path.startsWith('-')) return null;

  const base = clean[clean.length - 1] ?? '';
  const dot = base.lastIndexOf('.');
  if (dot < 0 || !DOC_EXTENSIONS.has(base.slice(dot + 1).toLowerCase())) return null;
  return path;
}

/**
 * Candidates, left to right: a markdown link target (group 1), a bare http(s)
 * URL (group 2), a bare path token that contains a `/` (group 3). A markdown
 * link consumes its own URL, so it is not matched twice.
 */
const CANDIDATE =
  /\[[^\]\n]*\]\(\s*<?([^)\s>]+)>?[^)\n]*\)|(https?:\/\/[^\s<>()[\]"'`]+)|(?<![\w/.:@%-])((?:\.{1,2}\/)?[\w@.+%-]+(?:\/[\w@.+%-]+)+)/gi;

const TRAILING_PUNCTUATION = /[.,;:!?]+$/;

function classify(target: string, repo: RepoRef2): DocLink | null {
  const value = target.replace(TRAILING_PUNCTUATION, '');
  if (/^https?:\/\//i.test(value)) {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      return null;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.hostname.toLowerCase() === 'github.com') {
      // /<owner>/<name>/blob/<ref>/<path> — the ref is ONE segment and is ignored: the
      // file is always read at the PR's head commit, never at a ref the author names.
      const m = /^\/([^/]+)\/([^/]+)\/blob\/[^/]+\/(.+)$/.exec(url.pathname);
      if (
        m &&
        m[1]!.toLowerCase() === repo.owner.toLowerCase() &&
        m[2]!.toLowerCase() === repo.name.toLowerCase()
      ) {
        const path = normalizeRepoPath(safeDecode(m[3]!));
        return path ? { kind: 'repo', path } : null;
      }
    }
    // Origin + pathname only: a query string may carry a token. Never fetched.
    return { kind: 'external', ref: (url.origin + url.pathname).slice(0, MAX_EXTERNAL_REF_CHARS) };
  }
  const path = normalizeRepoPath(safeDecode(value));
  return path ? { kind: 'repo', path } : null;
}

/**
 * Plan/spec document references in a text, in order of appearance, without
 * duplicates. A reference is a repo-relative file path with a document
 * extension, or a `github.com/<this repo>/blob/…` URL. Any other http(s) URL is
 * returned as `external` (recorded, never read; at most `maxExternal`).
 * Links to code are not documents and are dropped.
 */
export function extractDocLinks(text: string, repo: RepoRef2): DocLink[] {
  const seen = new Set<string>();
  const out: DocLink[] = [];
  let external = 0;
  for (const m of text.matchAll(CANDIDATE)) {
    const target = m[1] ?? m[2] ?? m[3];
    if (target === undefined) continue;
    const link = classify(target, repo);
    if (!link) continue;
    const key = link.kind === 'repo' ? `repo:${link.path}` : `ext:${link.ref}`;
    if (seen.has(key)) continue;
    if (link.kind === 'external') {
      if (external >= INTENT_LIMITS.maxExternal) continue;
      external += 1;
    }
    seen.add(key);
    out.push(link);
  }
  return out;
}
