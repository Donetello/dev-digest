import { appendFileSync } from 'node:fs';
import { toReviewPayload } from '@devdigest/reviewer-core';
import type { CiPostAs, UnifiedDiff } from '@devdigest/shared';
import { GitHubError, type GitHubClient, type ReviewComment } from './github.js';
import type { AgentOutcome } from './review.js';

const MARKER = '<!-- devdigest-review -->';
const MAX_BODY_CHARS = 60_000;

export interface Publication {
  body: string;
  comments: ReviewComment[];
}

/**
 * A zero-width space after the first character: no mention, no HTML tag, no image, and the text reads the
 * same. `&#` and `&commat;` are other spellings of `@`.
 */
const defuse = (text: string): string =>
  text.replace(/@(?=[\w-])|<(?=[A-Za-z!/?])|!(?=\[)|&(?=#|commat;)/g, '$&\u200B');

/**
 * Defuses Markdown that quotes model text. Only the content of a fence opened at column 0 is left as it is:
 * any narrower notion of code (inline spans) is a guess, and a wrong guess lets live markup through.
 */
function neutralise(markdown: string): string {
  let fence = '';
  let plainOnly = false;
  return markdown
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => {
      if (fence) {
        const close = /^ {0,3}(`+|~+)[ \t]*$/.exec(line)?.[1];
        if (close && close[0] === fence[0] && close.length >= fence.length) fence = '';
        return line;
      }
      // An indented fence may end where this reading would not see it: trust no code from here on.
      if (/^[ \t]+(```|~~~)/.test(line)) plainOnly = true;
      if (!plainOnly) fence = /^(`{3,}(?=[^`]*$)|~{3,})/.exec(line)?.[1] ?? '';
      return defuse(line);
    })
    .join('\n');
}

/** One publication per run: the gate summary, a notice if there is one, then a section per agent. */
export function compose(outcomes: AgentOutcome[], diff: UnifiedDiff | null, notice: string | null): Publication {
  const comments: ReviewComment[] = [];
  const sections = outcomes.map(({ review, result, failOn }) => {
    if (!review) return `## ${result.name}\n\n**Review failed:** ${result.error}`;
    // Not from toReviewPayload: its heading for an empty review says "Approved".
    if (review.findings.length === 0) return `## ${result.name}\n\n_No findings._`;
    const payload = toReviewPayload(review, { failOn, title: result.name, ...(diff ? { diff } : {}) });
    comments.push(...(payload.comments ?? []));
    return payload.body;
  });

  const blocked = outcomes.filter((o) => o.result.blockers > 0).length;
  const failed = outcomes.filter((o) => o.result.status === 'failed').length;
  const gate =
    blocked || failed
      ? `**Gate: failed** (agents with blocking findings: ${blocked}; agents that did not finish: ${failed})`
      : '**Gate: passed**';

  // The whole body at once: a fence left open in one section runs into the next. The marker stays as is.
  const full = `${MARKER}\n\n${neutralise([gate, ...(notice ? [`**Warning:** ${notice}`] : []), ...sections].join('\n\n'))}`;
  const note = '\n\n_Truncated._';
  const body = full.length > MAX_BODY_CHARS ? full.slice(0, MAX_BODY_CHARS - note.length) + note : full;
  return { body, comments: comments.map((c) => ({ ...c, body: neutralise(c.body) })) };
}

export function writeSummary(body: string): void {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) appendFileSync(file, `${body}\n`);
}

export async function publish(
  postAs: CiPostAs,
  github: GitHubClient,
  pull: { number: number; headSha: string },
  { body, comments }: Publication,
): Promise<void> {
  if (postAs === 'none') return;
  if (postAs === 'pr_comment') {
    const own = await github.findOwnComment(pull.number, MARKER);
    if (own === null) await github.createComment(pull.number, body);
    else await github.updateComment(own, body);
    return;
  }
  try {
    await github.createReview(pull.number, pull.headSha, body, comments);
  } catch (err) {
    // GitHub refuses the whole review for one line it cannot resolve.
    if (!(err instanceof GitHubError && err.status === 422 && comments.length > 0)) throw err;
    await github.createReview(pull.number, pull.headSha, body, []);
  }
}
