import type { IntentConfidence, IntentSource, IntentSourceKind } from '@devdigest/shared';
import type { PromptIntent } from '@devdigest/reviewer-core';

/**
 * Domain of the intent layer inside the reviews module: entity types and the
 * few pure rules around them. No I/O.
 */

/** A derived intent as it is stored and served. */
export interface StoredIntent {
  prId: string;
  intent: string;
  inScope: string[];
  outOfScope: string[];
  confidence: IntentConfidence;
  sources: IntentSource[];
  /** Provenance; null for rows saved before the intent layer existed. */
  provider: string | null;
  model: string | null;
  headSha: string | null;
  inputHash: string | null;
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
  updatedAt: Date;
}

/** What the use case hands the repository to save. */
export type NewStoredIntent = Omit<StoredIntent, 'prId' | 'updatedAt'>;

/** The pull request as the intent step needs it. */
export interface PullForIntent {
  id: string;
  number: number;
  title: string;
  body: string | null;
  branch: string;
  headSha: string;
  repo: { owner: string; name: string; clonePath: string | null };
}

/** Why the intent step produced nothing. A code only: never text from a source or from a model. */
export type IntentFailure = 'no_model_key' | 'model_error' | 'persist_failed' | 'unexpected';

/** Largest document read from the repository for the intent step. */
export const MAX_DOC_BYTES = 256 * 1024;

/**
 * True when the PR head moved after the intent was derived. An intent whose
 * head is unknown (derived before the layer recorded it) counts as stale.
 */
export function isStale(stored: StoredIntent, headSha: string): boolean {
  return stored.headSha !== headSha;
}

/** The review prompt's view of a stored intent: the kinds of sources actually read, each once. */
export function toPromptIntent(stored: StoredIntent): PromptIntent {
  const derivedFrom: IntentSourceKind[] = [];
  for (const s of stored.sources) {
    if (s.status === 'read' && !derivedFrom.includes(s.kind)) derivedFrom.push(s.kind);
  }
  return {
    intent: stored.intent,
    in_scope: stored.inScope,
    out_of_scope: stored.outOfScope,
    confidence: stored.confidence,
    derivedFrom,
  };
}

const NEW_FILE_HUNK = /^@@ -0,0 \+1(?:,\d+)? @@/;

/**
 * The text of a file from the patch that ADDS it (`@@ -0,0 +1,N @@`, every body
 * line `+…`). Any other patch (an edit, a deletion, a rename) has no whole-file
 * content and gives null.
 */
export function contentFromAddedPatch(patch: string | null): string | null {
  if (!patch) return null;
  const lines = patch.split(/\r?\n/);
  if (!NEW_FILE_HUNK.test(lines[0] ?? '')) return null;
  const out: string[] = [];
  for (const line of lines.slice(1)) {
    if (line.startsWith('+')) out.push(line.slice(1));
    else if (line.startsWith('\\')) continue; // "\ No newline at end of file"
    else if (line === '') continue; // trailing newline of the patch text
    else return null;
  }
  return out.join('\n');
}
