import type { ChatMessage } from './llm.js';

export interface PullRequest {
  title: string;
  files: string[];
  patch: string;
}

const MAX_PATCH_CHARS = 4000;

export function buildMessages(pr: PullRequest): ChatMessage[] {
  const patch =
    pr.patch.length > MAX_PATCH_CHARS ? `${pr.patch.slice(0, MAX_PATCH_CHARS)}\n[truncated]` : pr.patch;
  return [
    { role: 'system', content: 'Classify the pull request. Answer with JSON: {"risk":"low|medium|high","areas":[]}' },
    { role: 'user', content: `Title: ${pr.title}\nFiles:\n${pr.files.join('\n')}\n\n${patch}` },
  ];
}
