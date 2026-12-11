/**
 * Safe structured logging of prompt assembly.
 *
 * reviewer-core hands the executor a `PromptLogRecord` per LLM call: section
 * names, fixed sources and sizes — never content. This file turns it into the
 * pino fields, copying ONLY whitelisted keys (so a future field added to the
 * record cannot leak text into the log by accident), and decides whether the
 * verbose mode may be on.
 *
 * Default fields: correlation id (the run id), agent, provider, model, mode,
 * chunk position, per-section name/source/untrusted/chars/tokens/items,
 * totals. Verbose adds the chunk's file path (map-reduce) and per-item sizes
 * of list sections, and the executor switches to the exact tokenizer.
 * Verbose never adds content: no diff, spec text, skill bodies or PR body.
 *
 * Pure — no I/O.
 */
import type { PromptLogRecord, PromptSectionStat } from '@devdigest/reviewer-core';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

export interface PromptLogSettings {
  /** Verbose prompt logging is active. */
  verbose: boolean;
  /** Why a requested verbose mode was refused (null when not refused). */
  refusedReason: string | null;
}

/**
 * Verbose prompt logging is a local debugging aid: it is honoured only when
 * the API is bound to loopback and not running with NODE_ENV=production.
 */
export function resolvePromptLogVerbose(opts: {
  requested: boolean;
  nodeEnv: 'development' | 'test' | 'production';
  apiHost: string;
}): PromptLogSettings {
  if (!opts.requested) return { verbose: false, refusedReason: null };
  if (opts.nodeEnv === 'production') {
    return { verbose: false, refusedReason: 'PROMPT_LOG_VERBOSE is ignored in production' };
  }
  if (!LOOPBACK_HOSTS.has(opts.apiHost.trim().toLowerCase())) {
    return {
      verbose: false,
      refusedReason: `PROMPT_LOG_VERBOSE is ignored: API_HOST=${opts.apiHost} is not loopback`,
    };
  }
  return { verbose: true, refusedReason: null };
}

type SectionFields = Pick<PromptSectionStat, 'name' | 'source' | 'untrusted' | 'chars' | 'tokens'> &
  Partial<Pick<PromptSectionStat, 'items' | 'itemChars' | 'truncated'>>;

export interface PromptLogFields {
  event: 'prompt.assembled';
  correlationId?: string;
  agent: string;
  provider: string;
  model: string;
  mode: PromptLogRecord['mode'];
  chunk: { index: number; count: number; label?: string };
  sections: SectionFields[];
  totals: { chars: number; tokens: number };
  tokenCounter: PromptLogRecord['tokenCounter'];
  verbose: boolean;
}

function sectionFields(s: PromptSectionStat, verbose: boolean): SectionFields {
  return {
    name: s.name,
    source: s.source,
    untrusted: s.untrusted,
    chars: s.chars,
    tokens: s.tokens,
    ...(s.items !== undefined ? { items: s.items } : {}),
    ...(s.truncated !== undefined ? { truncated: s.truncated } : {}),
    ...(verbose && s.itemChars ? { itemChars: [...s.itemChars] } : {}),
  };
}

export function promptLogFields(
  record: PromptLogRecord,
  ctx: { verbose: boolean; agent: string; provider: string },
): PromptLogFields {
  return {
    event: 'prompt.assembled',
    ...(record.correlationId ? { correlationId: record.correlationId } : {}),
    agent: ctx.agent,
    provider: ctx.provider,
    model: record.model,
    mode: record.mode,
    chunk: {
      index: record.chunk.index,
      count: record.chunk.count,
      ...(ctx.verbose ? { label: record.chunk.label } : {}),
    },
    sections: record.sections.map((s) => sectionFields(s, ctx.verbose)),
    totals: { chars: record.totals.chars, tokens: record.totals.tokens },
    tokenCounter: record.tokenCounter,
    verbose: ctx.verbose,
  };
}
