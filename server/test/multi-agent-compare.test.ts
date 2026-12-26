import { describe, it, expect } from 'vitest';
import {
  compareFindings,
  titlesSimilar,
  type ComparedAgent,
  type ComparedFinding,
} from '../src/modules/multi-agent/domain/compare.js';

const RETRY_A = 'Retry-After header omitted on 429';
const RETRY_B = 'Missing Retry-After header';

const agent = (runId: string, state: ComparedAgent['state'] = 'result'): ComparedAgent => ({
  runId,
  agentName: `agent ${runId}`,
  state,
});

let seq = 0;
const finding = (
  runId: string,
  startLine: number,
  endLine: number,
  o: Partial<ComparedFinding> = {},
): ComparedFinding => ({
  id: `f${seq++}`,
  runId,
  severity: 'WARNING',
  title: RETRY_A,
  file: 'a.ts',
  startLine,
  endLine,
  confidence: 0.5,
  ...o,
});

const groupsOf = (agents: ComparedAgent[], findings: ComparedFinding[]) =>
  compareFindings(agents, findings).flatMap((l) => l.groups.map((g) => [...g.findingIds].sort()));

const TWO = [agent('r1'), agent('r2')];

describe('titlesSimilar (AC-33)', () => {
  it.each([
    [RETRY_A, RETRY_B],
    [
      'Division by zero in `rewardFor` when `rounds` is 0',
      'Division by zero when rounds is 0 produces infinite gold',
    ],
  ])('similar: %s / %s', (a, b) => {
    expect(titlesSimilar(a, b)).toBe(true);
  });

  it('not similar: one shared word', () => {
    expect(titlesSimilar(RETRY_A, '429 body has no machine-readable error code')).toBe(false);
  });

  it('a title of stop words only is similar to nothing', () => {
    expect(titlesSimilar('Of the, and by', 'Of the, and by')).toBe(false);
  });

  it('the same pair in two files, or on lines 10-12 and 13-15, is not grouped', () => {
    const one = finding('r1', 10, 12, { title: RETRY_A });
    expect(groupsOf(TWO, [one, finding('r2', 10, 12, { title: RETRY_B, file: 'b.ts' })])).toHaveLength(2);
    expect(groupsOf(TWO, [one, finding('r2', 13, 15, { title: RETRY_B })])).toHaveLength(2);
    expect(groupsOf(TWO, [one, finding('r2', 12, 15, { title: RETRY_B })])).toHaveLength(1);
  });
});

describe('locations and groups (AC-34, AC-35)', () => {
  it('chains overlapping ranges into one location', () => {
    const found = [
      finding('r1', 10, 12),
      finding('r2', 12, 15),
      finding('r1', 15, 20),
      finding('r2', 30, 31),
    ];
    // 30-31 is flagged by one agent only, so it is ordered before 10-20 (AC-40).
    expect(compareFindings(TWO, found).map((l) => [l.startLine, l.endLine])).toEqual([
      [30, 31],
      [10, 20],
    ]);
  });

  it('A similar to B and B similar to C -> one group, D alone, every finding once', () => {
    const a = finding('r1', 1, 9, { title: 'alpha beta' });
    const b = finding('r2', 1, 9, { title: 'alpha beta gamma delta' });
    const c = finding('r3', 1, 9, { title: 'gamma delta' });
    const dd = finding('r3', 1, 9, { title: 'unrelated words here' });
    const groups = groupsOf([agent('r1'), agent('r2'), agent('r3')], [a, b, c, dd]);
    expect(groups).toEqual([[a.id, b.id, c.id].sort(), [dd.id]]);
  });

  it('start_line above end_line counts as the reversed range', () => {
    const found = [finding('r1', 20, 10), finding('r2', 15, 15)];
    const [location, ...rest] = compareFindings(TWO, found);
    expect(rest).toEqual([]);
    expect(location).toMatchObject({ startLine: 10, endLine: 20 });
    expect(location!.groups).toHaveLength(1);
  });

  it('one agent twice at one place -> one group', () => {
    const found = [finding('r1', 5, 6), finding('r1', 5, 6, { title: RETRY_B })];
    const [location] = compareFindings(TWO, found);
    expect(location!.groups).toEqual([{ findingIds: found.map((f) => f.id) }]);
  });

  it('one file-wide finding joins the file into one location with separate groups', () => {
    const found = [
      finding('r1', 1, 500, { title: 'whole file is untested' }),
      finding('r1', 10, 12, { title: 'alpha beta' }),
      finding('r2', 40, 41, { title: 'gamma delta' }),
    ];
    const locations = compareFindings(TWO, found);
    expect(locations).toHaveLength(1);
    expect(locations[0]!.groups).toHaveLength(3);
  });

  it('no findings -> no locations', () => {
    expect(compareFindings(TWO, [])).toEqual([]);
  });
});

describe('conclusions and conflicts (AC-37, AC-38, AC-39, AC-75)', () => {
  it('returns one conclusion per agent: flagged, did_not_flag, no_result, running', () => {
    const agents = [agent('r1'), agent('r2'), agent('r3', 'no_result'), agent('r4', 'running')];
    const found = [finding('r1', 1, 2), finding('r1', 2, 3, { severity: 'SUGGESTION' })];
    const [location] = compareFindings(agents, found);
    expect(location!.takes).toEqual([
      { runId: 'r1', agentName: 'agent r1', state: 'flagged', severity: 'WARNING', findingIds: found.map((f) => f.id) },
      { runId: 'r2', agentName: 'agent r2', state: 'did_not_flag', severity: null, findingIds: [] },
      { runId: 'r3', agentName: 'agent r3', state: 'no_result', severity: null, findingIds: [] },
      { runId: 'r4', agentName: 'agent r4', state: 'running', severity: null, findingIds: [] },
    ]);
  });

  it('failed, stopped and lost-review agents are no_result at every location, never did_not_flag', () => {
    const agents = [agent('r1'), agent('failed', 'no_result'), agent('cancelled', 'no_result'), agent('deleted', 'no_result')];
    const locations = compareFindings(agents, [finding('r1', 1, 1), finding('r1', 9, 9)]);
    expect(locations).toHaveLength(2);
    for (const location of locations) {
      expect(location.takes.slice(1).map((t) => t.state)).toEqual(['no_result', 'no_result', 'no_result']);
    }
  });

  it.each([
    ['WARNING + did not flag', [agent('r1'), agent('r2')], ['WARNING'], true],
    ['CRITICAL + WARNING', [agent('r1'), agent('r2')], ['CRITICAL', 'WARNING'], true],
    ['WARNING + WARNING', [agent('r1'), agent('r2')], ['WARNING', 'WARNING'], false],
    ['WARNING + failed', [agent('r1'), agent('r2', 'no_result')], ['WARNING'], false],
  ] as const)('%s -> conflict %s', (_name, agents, severities, expected) => {
    const found = severities.map((severity, i) => finding(`r${i + 1}`, 1, 2, { severity }));
    expect(compareFindings([...agents], found)[0]!.isConflict).toBe(expected);
  });

  it('a finding carries no decision, so a dismissed one stays flagged and the conflict stays', () => {
    // Accept and dismiss are not an input of the comparison (AC-75).
    const [location] = compareFindings(TWO, [finding('r1', 1, 2)]);
    expect(location!.takes[0]!.state).toBe('flagged');
    expect(location!.isConflict).toBe(true);
  });
});

describe('order and title (AC-40, AC-73)', () => {
  it('different severities first, then flagged by some only, then no conflict', () => {
    const none = [finding('r1', 1, 1, { file: 'a.ts' }), finding('r2', 1, 1, { file: 'a.ts' })];
    const some = [finding('r1', 1, 1, { file: 'b.ts' })];
    const different = [
      finding('r1', 1, 1, { file: 'c.ts', severity: 'SUGGESTION' }),
      finding('r2', 1, 1, { file: 'c.ts' }),
    ];
    const found = [...none, ...some, ...different];
    expect(compareFindings(TWO, found).map((l) => l.file)).toEqual(['c.ts', 'b.ts', 'a.ts']);
  });

  it('inside a kind: severity from CRITICAL down, then file, then line', () => {
    const found = [
      finding('r1', 1, 1, { file: 'b.ts', severity: 'SUGGESTION' }),
      finding('r1', 9, 9, { file: 'b.ts' }),
      finding('r1', 3, 3, { file: 'b.ts' }),
      finding('r1', 7, 7, { file: 'a.ts' }),
      finding('r1', 8, 8, { file: 'z.ts', severity: 'CRITICAL' }),
    ];
    expect(compareFindings(TWO, found).map((l) => `${l.file}:${l.startLine}`)).toEqual([
      'z.ts:8',
      'a.ts:7',
      'b.ts:3',
      'b.ts:9',
      'b.ts:1',
    ]);
  });

  it('takes the title of the most severe, then most confident finding', () => {
    const found = [
      finding('r1', 1, 1, { title: 'first', severity: 'WARNING', confidence: 0.9 }),
      finding('r1', 1, 1, { title: 'second', severity: 'CRITICAL', confidence: 0.6 }),
      finding('r1', 1, 1, { title: 'third', severity: 'CRITICAL', confidence: 0.8 }),
    ];
    expect(compareFindings(TWO, found)[0]!.title).toBe('third');
  });

  it('among equals takes the finding of the first column', () => {
    const found = [
      finding('r2', 1, 1, { title: 'of the second column' }),
      finding('r1', 1, 1, { title: 'of the first column' }),
    ];
    expect(compareFindings(TWO, found)[0]!.title).toBe('of the first column');
  });
});
