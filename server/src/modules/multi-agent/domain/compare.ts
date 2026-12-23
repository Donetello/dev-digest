/**
 * Comparison of the findings of a multi-agent run: which findings describe one problem, where the
 * agents looked, and where they disagree. Pure and computed on every read; nothing is stored.
 */
import type { Severity } from '@devdigest/shared';

export interface ComparedAgent {
  runId: string;
  agentName: string | null;
  state: 'running' | 'result' | 'no_result';
}

export interface ComparedFinding {
  id: string;
  runId: string;
  severity: Severity;
  title: string;
  file: string;
  startLine: number;
  endLine: number;
  confidence: number;
}

export interface ComparedTake {
  runId: string;
  agentName: string | null;
  state: 'flagged' | 'did_not_flag' | 'no_result' | 'running';
  severity: Severity | null;
  findingIds: string[];
}

export interface ComparedLocation {
  file: string;
  startLine: number;
  endLine: number;
  title: string;
  isConflict: boolean;
  groups: { findingIds: string[] }[];
  takes: ComparedTake[];
}

const STOP_WORDS = new Set('a an the in on of to for and or is are with by at from'.split(' '));
const MIN_SHARED_WORDS = 2;
const MIN_SHARED_SHARE = 0.5;
const RANK: Record<Severity, number> = { CRITICAL: 3, WARNING: 2, SUGGESTION: 1 };

function words(title: string): Set<string> {
  const found = title.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(found.filter((word) => !STOP_WORDS.has(word)));
}

/** Equal non-empty word sets, or at least 2 shared words that are half of the smaller set. */
export function titlesSimilar(a: string, b: string): boolean {
  const first = words(a);
  const second = words(b);
  const smaller = Math.min(first.size, second.size);
  if (smaller === 0) return false;
  const shared = [...first].filter((word) => second.has(word)).length;
  if (shared === first.size && shared === second.size) return true;
  return shared >= MIN_SHARED_WORDS && shared >= smaller * MIN_SHARED_SHARE;
}

/** A finding with its lines in ascending order. */
interface Placed {
  finding: ComparedFinding;
  from: number;
  to: number;
}

/** Both ends included. */
const overlap = (a: Placed, b: Placed): boolean => a.from <= b.to && b.from <= a.to;

/** The findings of one file, split where no line range connects them. */
function clusters(placed: Placed[]): Placed[][] {
  const out: Placed[][] = [];
  let end = -Infinity;
  for (const item of [...placed].sort((a, b) => a.from - b.from)) {
    if (item.from > end) out.push([]);
    out[out.length - 1]!.push(item);
    end = Math.max(end, item.to);
  }
  return out;
}

/** Findings joined by similar pairs, directly or through other findings. */
function groupSimilar(items: Placed[]): Placed[][] {
  let groups: Placed[][] = [];
  for (const item of items) {
    const joins = (group: Placed[]) =>
      group.some((other) => overlap(item, other) && titlesSimilar(item.finding.title, other.finding.title));
    const joined = groups.filter(joins);
    const merged = [...joined.flat(), item];
    groups = [...groups.filter((group) => !joined.includes(group)), merged];
  }
  return groups;
}

interface Ranked {
  location: ComparedLocation;
  /** 0: severities differ; 1: flagged by some agents only; 2: no conflict. */
  kind: number;
  severity: number;
}

function locate(agents: ComparedAgent[], file: string, items: Placed[], column: Map<string, number>): Ranked {
  const columnOf = (p: Placed) => column.get(p.finding.runId)!;
  const inOrder = [...items].sort(
    (a, b) => columnOf(a) - columnOf(b) || a.from - b.from || a.finding.id.localeCompare(b.finding.id),
  );
  // The sort is stable, so among equals the first column wins.
  const [lead] = [...inOrder].sort(
    (a, b) =>
      RANK[b.finding.severity] - RANK[a.finding.severity] || b.finding.confidence - a.finding.confidence,
  );

  const takes = agents.map((agent): ComparedTake => {
    const own = inOrder.filter((p) => p.finding.runId === agent.runId).map((p) => p.finding);
    const base = { runId: agent.runId, agentName: agent.agentName };
    if (agent.state !== 'result') return { ...base, state: agent.state, severity: null, findingIds: [] };
    if (own.length === 0) return { ...base, state: 'did_not_flag', severity: null, findingIds: [] };
    const highest = own.reduce((top, f) => (RANK[f.severity] > RANK[top] ? f.severity : top), own[0]!.severity);
    return { ...base, state: 'flagged', severity: highest, findingIds: own.map((f) => f.id) };
  });

  const withResult = takes.filter((t) => t.state === 'flagged' || t.state === 'did_not_flag');
  const severities = new Set(withResult.flatMap((t) => (t.severity ? [t.severity] : [])));
  const missed = withResult.some((t) => t.state === 'did_not_flag');
  const isConflict = withResult.length >= 2 && (missed || severities.size > 1);

  return {
    kind: severities.size > 1 ? 0 : isConflict ? 1 : 2,
    severity: RANK[lead!.finding.severity],
    location: {
      file,
      startLine: Math.min(...items.map((p) => p.from)),
      endLine: Math.max(...items.map((p) => p.to)),
      title: lead!.finding.title,
      isConflict,
      groups: groupSimilar(inOrder).map((group) => ({ findingIds: group.map((p) => p.finding.id) })),
      takes,
    },
  };
}

/** `agents` are in the order of the columns. A finding of an agent without a result is left out. */
export function compareFindings(agents: ComparedAgent[], findings: ComparedFinding[]): ComparedLocation[] {
  const column = new Map(agents.map((agent, index) => [agent.runId, index]));
  const byFile = new Map<string, Placed[]>();
  for (const finding of findings) {
    const index = column.get(finding.runId);
    if (index === undefined || agents[index]!.state !== 'result') continue;
    const placed = {
      finding,
      from: Math.min(finding.startLine, finding.endLine),
      to: Math.max(finding.startLine, finding.endLine),
    };
    const list = byFile.get(finding.file);
    if (list) list.push(placed);
    else byFile.set(finding.file, [placed]);
  }

  const ranked = [...byFile].flatMap(([file, placed]) =>
    clusters(placed).map((items) => locate(agents, file, items, column)),
  );
  ranked.sort(
    (a, b) =>
      a.kind - b.kind ||
      b.severity - a.severity ||
      a.location.file.localeCompare(b.location.file) ||
      a.location.startLine - b.location.startLine,
  );
  return ranked.map((r) => r.location);
}
