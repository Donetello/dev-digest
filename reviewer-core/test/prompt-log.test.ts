/**
 * Prompt-assembly log record — metadata about each prompt section (name,
 * source, size) WITHOUT its content. The record is what the server writes to
 * its log, so the tests pin two things: the shape is useful, and no section
 * text (diff, specs, secrets in skills, PR body…) can leak through it.
 */
import { describe, it, expect } from 'vitest';
import { MockLLMProvider, MockGitClient } from '../../server/src/adapters/mocks.js';
import { assemblePrompt, describePromptSections, reviewPullRequest, type PromptLogRecord } from '../src/index.js';

const SECRET = 'sk_live_DO_NOT_LOG_4242';
const SPEC = 'PRIVATE-SPEC: pricing formula is cost * 3.7';
const DIFF = `diff --git a/a.ts b/a.ts\n+const key = "${SECRET}";`;

const parts = {
  system: `agent system prompt ${SECRET}`,
  task: 'Review PR #7',
  prDescription: `body mentions ${SECRET}`,
  skills: [`skill one ${SECRET}`, 'skill two'],
  memory: ['remember this'],
  specs: [
    { path: 'docs/pricing-PATH.md', text: SPEC },
    { path: 'docs/second.md', text: 'second spec chunk' },
  ],
  repoMap: 'map of the repo',
  callers: 'callers digest',
  intent: {
    intent: 'Rotate the key',
    in_scope: ['config'],
    out_of_scope: [],
    confidence: 'medium' as const,
    derivedFrom: ['description' as const],
  },
  diff: DIFF,
};

describe('describePromptSections', () => {
  const { sections } = assemblePrompt(parts);

  it('lists every rendered section in prompt order with a fixed source', () => {
    expect(sections.map((s) => [s.name, s.source])).toEqual([
      ['system', 'agent-config'],
      ['injection-guard', 'engine'],
      ['task', 'pr-metadata'],
      ['pr-description', 'pr-author'],
      ['pr-intent', 'intent-layer'],
      ['skills', 'skills'],
      ['memory', 'memory'],
      ['repo-map', 'repo-intel'],
      ['project-context', 'project-specs'],
      ['callers', 'repo-intel'],
      ['diff', 'diff'],
    ]);
  });

  it('omits sections that are absent from the prompt', () => {
    const minimal = assemblePrompt({ system: 's', diff: 'd' }).sections.map((s) => s.name);
    expect(minimal).toEqual(['system', 'injection-guard', 'diff']);
  });

  it('records char lengths, item counts and the untrusted flag', () => {
    const byName = Object.fromEntries(sections.map((s) => [s.name, s]));
    expect(byName.system!.chars).toBe(parts.system.length);
    expect(byName.skills!.items).toBe(2);
    expect(byName.skills!.itemChars).toEqual(parts.skills.map((s) => s.length));
    expect(byName['project-context']!.items).toBe(2);
    expect(byName.diff!.untrusted).toBe(true);
    expect(byName.system!.untrusted).toBe(false);
    // The diff section counts what is actually sent (heading + delimiters too).
    expect(byName.diff!.chars).toBeGreaterThan(DIFF.length);
  });

  it('marks a truncated PR description', () => {
    const long = assemblePrompt({ system: 's', diff: 'd', prDescription: 'x'.repeat(5000) });
    const pr = long.sections.find((s) => s.name === 'pr-description')!;
    expect(pr.truncated).toBe(true);
    expect(sections.find((s) => s.name === 'pr-description')!.truncated).toBe(false);
  });

  it('never carries section content', () => {
    const json = JSON.stringify(sections);
    expect(json).not.toContain(SECRET);
    expect(json).not.toContain('PRIVATE-SPEC');
    expect(json).not.toContain('pricing-PATH');
    expect(json).not.toContain('Rotate the key');
  });

  it('counts tokens with the injected counter, else approximates chars/4', () => {
    const exact = describePromptSections(parts, () => 1);
    expect(exact.tokenCounter).toBe('injected');
    expect(exact.sections.every((s) => s.tokens === 1)).toBe(true);
    const approx = describePromptSections(parts);
    expect(approx.tokenCounter).toBe('approx');
    const sys = approx.sections.find((s) => s.name === 'system')!;
    expect(sys.tokens).toBe(Math.ceil(sys.chars / 4));
  });
});

describe('reviewPullRequest → onPromptAssembled', () => {
  const clean = { verdict: 'approve', summary: 'ok', score: 100, findings: [] };

  it('reports one record per LLM call with model, mode, chunk and correlation id', async () => {
    const llm = new MockLLMProvider('openai', { structured: clean });
    const diff = await new MockGitClient().diff();
    const records: PromptLogRecord[] = [];

    await reviewPullRequest({
      systemPrompt: `sys ${SECRET}`,
      model: 'deepseek/deepseek-v4-flash',
      diff,
      llm,
      specs: [{ path: 'docs/pricing-PATH.md', text: SPEC }],
      correlationId: 'run-123',
      countTokens: (t) => t.length,
      onPromptAssembled: (r) => records.push(r),
    });

    expect(records).toHaveLength(llm.calls.length);
    const [r] = records;
    expect(r!.correlationId).toBe('run-123');
    expect(r!.model).toBe('deepseek/deepseek-v4-flash');
    expect(r!.mode).toBe('single-pass');
    expect(r!.chunk).toEqual({ index: 1, count: 1, label: 'all files' });
    expect(r!.tokenCounter).toBe('injected');
    // totals match the messages actually sent to the model
    const msgs = (llm.calls[0]!.req as { messages: { content: string }[] }).messages;
    expect(r!.totals.chars).toBe(msgs.reduce((n, m) => n + m.content.length, 0));
    const json = JSON.stringify(records);
    expect(json).not.toContain(SECRET);
    expect(json).not.toContain('PRIVATE-SPEC');
    expect(json).not.toContain('pricing-PATH');
    expect(json).not.toContain(diff.raw.slice(0, 40));
  });

  it('totals: chars and tokens are both counted over the messages actually sent', async () => {
    const diff = await new MockGitClient().diff();
    const run = async (countTokens?: (t: string) => number) => {
      const llm = new MockLLMProvider('openai', { structured: clean });
      const records: PromptLogRecord[] = [];
      await reviewPullRequest({
        systemPrompt: 'sys',
        model: 'm',
        diff,
        llm,
        task: 'Review PR #1',
        skills: ['a', 'b'],
        ...(countTokens ? { countTokens } : {}),
        onPromptAssembled: (r) => records.push(r),
      });
      const msgs = (llm.calls[0]!.req as { messages: { content: string }[] }).messages;
      return { r: records[0]!, msgs };
    };

    // A counter of 1 token per char makes tokens and chars directly comparable:
    // the separators between sections must be counted in both, or not at all.
    const exact = await run((t) => t.length);
    expect(exact.r.totals.tokens).toBe(exact.r.totals.chars);

    // Approximation applies the same per-message rule.
    const approx = await run();
    expect(approx.r.totals.tokens).toBe(
      approx.msgs.reduce((n, m) => n + Math.ceil(m.content.length / 4), 0),
    );
  });

  it('a throwing sink never breaks the review', async () => {
    const llm = new MockLLMProvider('openai', { structured: clean });
    const diff = await new MockGitClient().diff();
    const outcome = await reviewPullRequest({
      systemPrompt: 's',
      model: 'm',
      diff,
      llm,
      onPromptAssembled: () => {
        throw new Error('logger down');
      },
    });
    expect(outcome.review.verdict).toBe('approve');
  });
});
