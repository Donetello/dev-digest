import { describe, it, expect } from 'vitest';
import type { PromptLogRecord } from '@devdigest/reviewer-core';
import { promptLogFields, resolvePromptLogVerbose } from '../src/platform/prompt-log.js';
import { loadConfig } from '../src/platform/config.js';

/** Safe structured logging of prompt assembly — the server half. */

const record: PromptLogRecord = {
  correlationId: 'run-1',
  model: 'deepseek/deepseek-v4-flash',
  mode: 'map-reduce',
  chunk: { index: 2, count: 3, label: 'src/secret-plans/pricing.ts' },
  sections: [
    { name: 'system', source: 'agent-config', untrusted: false, chars: 120, tokens: 30 },
    {
      name: 'project-context',
      source: 'project-specs',
      untrusted: true,
      chars: 900,
      tokens: 225,
      items: 2,
      itemChars: [500, 380],
    },
    { name: 'diff', source: 'diff', untrusted: true, chars: 4000, tokens: 1000 },
  ],
  totals: { chars: 5100, tokens: 1255 },
  tokenCounter: 'approx',
};

describe('promptLogFields', () => {
  it('default: names, sources, sizes, model and correlation id — no paths, no per-item sizes', () => {
    const f = promptLogFields(record, { verbose: false, agent: 'Security', provider: 'openrouter' });
    expect(f).toMatchObject({
      event: 'prompt.assembled',
      correlationId: 'run-1',
      agent: 'Security',
      provider: 'openrouter',
      model: 'deepseek/deepseek-v4-flash',
      mode: 'map-reduce',
      chunk: { index: 2, count: 3 },
      totals: { chars: 5100, tokens: 1255 },
      tokenCounter: 'approx',
      verbose: false,
    });
    expect(f.sections).toEqual([
      { name: 'system', source: 'agent-config', untrusted: false, chars: 120, tokens: 30 },
      { name: 'project-context', source: 'project-specs', untrusted: true, chars: 900, tokens: 225, items: 2 },
      { name: 'diff', source: 'diff', untrusted: true, chars: 4000, tokens: 1000 },
    ]);
    expect(JSON.stringify(f)).not.toContain('pricing.ts');
  });

  it('verbose: adds the chunk file path and per-item sizes, still no content fields', () => {
    const f = promptLogFields(record, { verbose: true, agent: 'Security', provider: 'openrouter' });
    expect(f.chunk).toEqual({ index: 2, count: 3, label: 'src/secret-plans/pricing.ts' });
    expect(f.sections[1]).toMatchObject({ itemChars: [500, 380] });
    expect(f.verbose).toBe(true);
  });

  it('whitelists fields: an unexpected key on the record is not passed through', () => {
    const leaky = {
      ...record,
      sections: [{ ...record.sections[0]!, text: 'SECRET BODY' }],
      diff: 'RAW DIFF',
    } as unknown as PromptLogRecord;
    const json = JSON.stringify(promptLogFields(leaky, { verbose: true, agent: 'a', provider: 'p' }));
    expect(json).not.toContain('SECRET BODY');
    expect(json).not.toContain('RAW DIFF');
  });
});

describe('resolvePromptLogVerbose — local only', () => {
  it('off unless requested', () => {
    expect(resolvePromptLogVerbose({ requested: false, nodeEnv: 'development', apiHost: '127.0.0.1' })).toEqual({
      verbose: false,
      refusedReason: null,
    });
  });

  it.each(['127.0.0.1', 'localhost', '::1'])('on for a loopback bind (%s) outside production', (apiHost) => {
    expect(resolvePromptLogVerbose({ requested: true, nodeEnv: 'development', apiHost }).verbose).toBe(true);
  });

  it('refused in production', () => {
    const r = resolvePromptLogVerbose({ requested: true, nodeEnv: 'production', apiHost: '127.0.0.1' });
    expect(r.verbose).toBe(false);
    expect(r.refusedReason).toMatch(/production/);
  });

  it('refused when the API listens beyond loopback', () => {
    const r = resolvePromptLogVerbose({ requested: true, nodeEnv: 'development', apiHost: '0.0.0.0' });
    expect(r.verbose).toBe(false);
    expect(r.refusedReason).toMatch(/0\.0\.0\.0/);
  });

  it('is wired through loadConfig from PROMPT_LOG_VERBOSE', () => {
    expect(loadConfig({ PROMPT_LOG_VERBOSE: 'true' }).promptLog.verbose).toBe(true);
    expect(loadConfig({}).promptLog.verbose).toBe(false);
    expect(loadConfig({ PROMPT_LOG_VERBOSE: 'true', NODE_ENV: 'production' }).promptLog).toMatchObject({
      verbose: false,
    });
    expect(loadConfig({ PROMPT_LOG_VERBOSE: 'true', API_HOST: '0.0.0.0' }).promptLog.verbose).toBe(false);
  });
});
