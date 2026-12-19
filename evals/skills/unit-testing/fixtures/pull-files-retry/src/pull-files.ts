export interface PullFile {
  path: string;
  additions: number;
  deletions: number;
}

interface ApiFile {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
}

export class GitHubError extends Error {
  constructor(readonly status: number) {
    super(`GitHub answered ${status}`);
    this.name = 'GitHubError';
  }
}

const PAGE_SIZE = 100;
const MAX_ATTEMPTS = 3;
const BASE_DELAY_MS = 1000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function getPage(url: string): Promise<ApiFile[]> {
  const token = process.env.GITHUB_TOKEN;
  const headers: Record<string, string> = { accept: 'application/vnd.github+json' };
  if (token) headers.authorization = `Bearer ${token}`;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers });
    if (res.ok) return (await res.json()) as ApiFile[];
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt === MAX_ATTEMPTS) throw new GitHubError(res.status);
    await sleep(BASE_DELAY_MS * 2 ** (attempt - 1));
  }
}

export async function listPullFiles(repo: string, number: number): Promise<PullFile[]> {
  const files: PullFile[] = [];
  for (let page = 1; ; page++) {
    const batch = await getPage(
      `https://api.github.com/repos/${repo}/pulls/${number}/files?per_page=${PAGE_SIZE}&page=${page}`,
    );
    for (const f of batch) {
      if (f.status === 'removed') continue;
      files.push({ path: f.filename, additions: f.additions, deletions: f.deletions });
    }
    if (batch.length < PAGE_SIZE) return files;
  }
}
