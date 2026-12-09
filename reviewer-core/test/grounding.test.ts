import { describe, it, expect } from 'vitest';
import type { Finding, Review } from '@devdigest/shared';
import { MockLLMProvider, MockGitClient } from '../../server/src/adapters/mocks.js';
import { groundFindings, reviewPullRequest } from '../src/index.js';
import { reconcileVerdict } from '../src/review/reduce.js';

function f(partial: Partial<Finding>): Finding {
  return {
    id: 'x',
    severity: 'WARNING',
    category: 'bug',
    title: 't',
    file: 'src/config.ts',
    start_line: 11,
    end_line: 11,
    rationale: 'r',
    confidence: 0.8,
    ...partial,
  };
}

describe('groundFindings', () => {
  it('a model-supplied huge line range does not stall the event loop', async () => {
    const diff = await new MockGitClient().diff();
    const start = Date.now();
    const hit = groundFindings([f({ start_line: 1, end_line: 2_000_000_000 })], diff);
    const miss = groundFindings([f({ start_line: 5_000, end_line: 2_000_000_000 })], diff);
    expect(Date.now() - start).toBeLessThan(250);
    expect(hit.kept).toHaveLength(1);
    expect(miss.kept).toHaveLength(0);
  });

  it('fullFileKinds narrows which kinds may skip the line gate', async () => {
    const diff = await new MockGitClient().diff();
    const leak = f({ kind: 'secret_leak', start_line: 999, end_line: 999 });
    expect(groundFindings([leak], diff).kept).toHaveLength(1);
    expect(groundFindings([leak], diff, { fullFileKinds: [] }).kept).toHaveLength(0);
    expect(groundFindings([leak], diff, { fullFileKinds: ['lethal_trifecta'] }).kept).toHaveLength(0);
  });
});

describe('reviewPullRequest — model output cannot bypass or contradict grounding', () => {
  const review = (over: Partial<Review>): Review => ({ verdict: 'approve', summary: 's', score: 50, findings: [], ...over });

  it('drops a model finding tagged secret_leak that cites a line outside the diff', async () => {
    const llm = new MockLLMProvider('openai', {
      structured: review({ findings: [f({ kind: 'secret_leak', start_line: 999, end_line: 999 })] }),
    });
    const outcome = await reviewPullRequest({ systemPrompt: 's', model: 'm', diff: await new MockGitClient().diff(), llm });
    expect(outcome.review.findings).toHaveLength(0);
    expect(outcome.grounding).toBe('0/1 passed');
  });

  it('keeps a model lethal_trifecta on an unchanged line of a changed file (the agent prompt asks for that kind)', async () => {
    const llm = new MockLLMProvider('openai', {
      structured: review({ findings: [f({ kind: 'lethal_trifecta', severity: 'CRITICAL', start_line: 999, end_line: 999 })] }),
    });
    const outcome = await reviewPullRequest({ systemPrompt: 's', model: 'm', diff: await new MockGitClient().diff(), llm });
    expect(outcome.review.findings).toHaveLength(1);
  });

  it('request_changes with every finding dropped by grounding is downgraded to comment', async () => {
    const llm = new MockLLMProvider('openai', {
      structured: review({ verdict: 'request_changes', findings: [f({ start_line: 999, end_line: 999 })] }),
    });
    const outcome = await reviewPullRequest({ systemPrompt: 's', model: 'm', diff: await new MockGitClient().diff(), llm });
    expect(outcome.review.verdict).toBe('comment');
    expect(outcome.review.score).toBe(100);
  });

  it('approve with a grounded CRITICAL becomes request_changes', async () => {
    const llm = new MockLLMProvider('openai', {
      structured: review({ verdict: 'approve', findings: [f({ severity: 'CRITICAL' })] }),
    });
    const outcome = await reviewPullRequest({ systemPrompt: 's', model: 'm', diff: await new MockGitClient().diff(), llm });
    expect(outcome.review.verdict).toBe('request_changes');
  });

  it('reconcileVerdict leaves consistent verdicts alone', () => {
    expect(reconcileVerdict('approve', [])).toBe('approve');
    expect(reconcileVerdict('comment', [f({})])).toBe('comment');
    expect(reconcileVerdict('request_changes', [f({})])).toBe('request_changes');
    expect(reconcileVerdict('approve', [f({})])).toBe('approve');
  });
});
