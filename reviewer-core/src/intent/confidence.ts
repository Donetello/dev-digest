import type { IntentConfidence } from '@devdigest/shared';
import { INTENT_LIMITS } from './limits.js';

/**
 * The confidence rule. The level the SOURCES allow is decided here, in code;
 * the model may only lower it (see `deriveIntent`), never raise it.
 */

const RANK: Record<IntentConfidence, number> = { low: 0, medium: 1, high: 2 };

const HTML_COMMENT = /<!--[\s\S]*?-->/g;
const HEADING_LINE = /^\s*#{1,6}\s/;
const EMPTY_CHECKBOX_LINE = /^\s*[-*+]\s*\[ \]/;

/**
 * True when the description says something beyond a PR template: after removing
 * HTML comments, markdown headings and unchecked checklist items, at least
 * `substantiveChars` characters of text remain.
 */
export function isSubstantiveDescription(text: string | null | undefined): boolean {
  if (!text) return false;
  const prose = text
    .replace(HTML_COMMENT, ' ')
    .split(/\r?\n/)
    .filter((line) => !HEADING_LINE.test(line) && !EMPTY_CHECKBOX_LINE.test(line))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  return prose.length >= INTENT_LIMITS.substantiveChars;
}

/**
 * `high` when the linked issue or at least one plan/spec document was read,
 * `medium` when only a substantive description exists, `low` otherwise
 * (intent inferred from commits, branch name and file paths).
 */
export function confidenceFromSources(input: {
  issueRead: boolean;
  docsRead: number;
  description: string | null | undefined;
}): IntentConfidence {
  if (input.issueRead || input.docsRead > 0) return 'high';
  if (isSubstantiveDescription(input.description)) return 'medium';
  return 'low';
}

/** The lower of two levels. */
export function lowerConfidence(a: IntentConfidence, b: IntentConfidence): IntentConfidence {
  return RANK[a] <= RANK[b] ? a : b;
}
