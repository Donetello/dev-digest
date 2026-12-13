import type { ApiClient } from './api/client.js';
import { ApiError } from './api/errors.js';

const NAME_SEGMENT = /^[A-Za-z0-9_.-]{1,100}$/;
const EXAMPLE = 'Donetello/pomrok';

function clipText(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

/** "owner/name" → parts; null when not exactly two GitHub-name segments ([A-Za-z0-9_.-]{1,100}, not "." / ".."). */
export function parseRepo(input: string): { owner: string; name: string } | null {
  if (input.length > 201) return null;
  const parts = input.split('/');
  if (parts.length !== 2) return null;
  const [owner, name] = parts as [string, string];
  for (const p of [owner, name]) {
    if (p === '.' || p === '..' || !NAME_SEGMENT.test(p)) return null;
  }
  return { owner, name };
}

/** The text is the forward-leading message for the model. */
export class RefError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RefError';
  }
}

/** Parses `owner/name` or throws a RefError that shows the expected format. Purely local. */
export function requireRepo(repo: string): { owner: string; name: string } {
  const parsed = parseRepo(repo);
  if (!parsed) throw new RefError(`repo must be "owner/name", e.g. "${EXAMPLE}"; got "${clipText(repo, 80)}".`);
  return parsed;
}

export class RefResolver {
  private readonly repos = new Map<string, { repoId: string; label: string }>();
  private readonly pulls = new Map<string, { prId: string; label: string }>();

  constructor(private readonly api: ApiClient) {}

  /** GET /repos only. Case-insensitive match on full_name. */
  async resolveRepo(repo: string): Promise<{ repoId: string; label: string }> {
    const parsed = requireRepo(repo);
    const key = `${parsed.owner}/${parsed.name}`.toLowerCase();
    const cached = this.repos.get(key);
    if (cached) return cached;
    const all = await this.api.listRepos();
    const found = all.find((r) => r.full_name.toLowerCase() === key);
    if (!found) {
      const known = all.slice(0, 10).map((r) => r.full_name);
      throw new RefError(
        `Repository '${repo}' is not added to DevDigest. Known repositories: ${known.length ? known.join(', ') : 'none'}. ` +
          'Add it in the DevDigest UI (Repositories), or call again with one of these.',
      );
    }
    const value = { repoId: found.id, label: found.full_name };
    this.repos.set(key, value);
    return value;
  }

  /** GET /repos/:id/pulls/:number only: reads the stored PR, never syncs or writes. 404 → RefError with a next step. */
  async lookupPull(repoId: string, label: string, pr: number): Promise<{ prId: string; label: string }> {
    const key = `${repoId}#${pr}`;
    const cached = this.pulls.get(key);
    if (cached) return cached;
    let found;
    try {
      found = await this.api.findPull(repoId, pr);
    } catch (e) {
      if (e instanceof ApiError && e.kind === 'not_found') {
        throw new RefError(
          `PR #${pr} of ${label} is not known to DevDigest yet. Open the repository's pull requests in the DevDigest UI (it syncs from GitHub) ` +
            'or call run_agent_on_pr for it, then call get_blast_radius again.',
        );
      }
      throw e;
    }
    const value = { prId: found.id, label: `${label}#${pr}` };
    this.pulls.set(key, value);
    return value;
  }

  /** GET /repos/:id/pulls (syncs with GitHub). */
  async resolvePull(repoId: string, label: string, pr: number): Promise<{ prId: string; label: string }> {
    const key = `${repoId}#${pr}`;
    const cached = this.pulls.get(key);
    if (cached) return cached;
    const pulls = await this.api.listPulls(repoId);
    const found = pulls.find((p) => p.number === pr);
    if (!found || found.id == null) {
      throw new RefError(
        `PR #${pr} not found in ${label}. DevDigest syncs open and recently closed PRs from GitHub; check the number on GitHub and call again.`,
      );
    }
    const value = { prId: found.id, label: `${label}#${pr}` };
    this.pulls.set(key, value);
    return value;
  }
}
