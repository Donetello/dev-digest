import { githubBlobUrl } from "@/lib/github-urls";

/**
 * GitHub link to a caller's line. Lines come from the index, so the link is pinned to the indexed
 * SHA and falls back to the PR head. No repo or no SHA at all → null (the row renders as text).
 */
export function callerHref(
  repoFullName: string | null,
  indexedSha: string | null,
  headSha: string | null,
  file: string,
  line: number,
): string | null {
  const sha = indexedSha ?? headSha;
  if (!repoFullName || !sha) return null;
  return githubBlobUrl(repoFullName, sha, file, line);
}
