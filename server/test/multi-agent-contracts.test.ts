import { describe, it, expect } from 'vitest';
import { MultiAgentRun, MultiAgentRunStart, MULTI_AGENT_MAX } from '@devdigest/shared';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ids = (n: number) => Array.from({ length: n }, (_, i) => uuid(i + 1));

const FINDING = {
  id: uuid(20),
  review_id: uuid(21),
  severity: 'WARNING',
  category: 'bug',
  title: 'Missing Retry-After header',
  file: 'src/ratelimit.ts',
  start_line: 10,
  end_line: 12,
  rationale: 'why',
  suggestion: null,
  confidence: 0.8,
  kind: 'finding',
  accepted_at: null,
  dismissed_at: null,
  learned: false,
};

const COLUMN = {
  run_id: uuid(10),
  agent_id: uuid(1),
  agent_name: 'Security Reviewer',
  provider: 'openai',
  model: 'gpt-4.1',
  status: 'done',
  phase: null,
  verdict: 'comment',
  score: 80,
  summary: 's',
  duration_ms: 8000,
  cost_usd: 0.02,
  error: null,
  grounding: '1/1 passed',
  findings: [FINDING],
};

const RUN = {
  id: uuid(30),
  pr_id: uuid(31),
  pr_number: 482,
  ran_at: '2026-12-22T10:00:00.000Z',
  agent_count: 2,
  status: 'finished',
  head_sha: 'a1b2c3d4',
  head_changed: false,
  total_duration_ms: 9000,
  total_cost_usd: 0.02,
  cost_complete: false,
  columns: [COLUMN, { ...COLUMN, run_id: uuid(11), agent_id: null, agent_name: null, status: 'cancelled', findings: null }],
  locations: [
    {
      file: 'src/ratelimit.ts',
      start_line: 10,
      end_line: 12,
      title: FINDING.title,
      is_conflict: false,
      groups: [{ finding_ids: [FINDING.id] }],
      takes: [
        { run_id: uuid(10), agent_name: 'Security Reviewer', state: 'flagged', severity: 'WARNING', finding_ids: [FINDING.id] },
        { run_id: uuid(11), agent_name: null, state: 'no_result', severity: null, finding_ids: [] },
      ],
    },
  ],
};

describe('multi-agent contracts', () => {
  it('a full MultiAgentRun parses unchanged, with findings and agent_id null', () => {
    expect(MultiAgentRun.parse(RUN)).toEqual(RUN);
  });

  it('accepts 1 and MULTI_AGENT_MAX different agent ids', () => {
    expect(MULTI_AGENT_MAX).toBe(8);
    expect(MultiAgentRunStart.safeParse({ agent_ids: ids(1) }).success).toBe(true);
    expect(MultiAgentRunStart.safeParse({ agent_ids: ids(MULTI_AGENT_MAX) }).success).toBe(true);
  });

  it.each([
    ['none', []],
    ['nine', ids(9)],
    ['a repeated id', [uuid(1), uuid(1)]],
    ['a malformed id', ['not-a-uuid']],
  ])('rejects %s', (_name, agentIds) => {
    expect(MultiAgentRunStart.safeParse({ agent_ids: agentIds }).success).toBe(false);
  });
});
