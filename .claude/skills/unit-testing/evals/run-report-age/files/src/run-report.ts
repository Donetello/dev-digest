import { randomUUID } from 'node:crypto';

export type Severity = 'CRITICAL' | 'WARNING' | 'SUGGESTION';

export interface Finding {
  severity: Severity;
  file: string;
  line: number;
  title: string;
}

export interface RunReport {
  id: string;
  createdAt: string;
  headline: string;
  body: string;
}

const ORDER: Severity[] = ['CRITICAL', 'WARNING', 'SUGGESTION'];
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function buildRunReport(repo: string, findings: Finding[]): RunReport {
  const createdAt = new Date().toISOString();
  const counts = ORDER.map((severity) => ({
    severity,
    count: findings.filter((f) => f.severity === severity).length,
  })).filter((c) => c.count > 0);
  const summary =
    counts.length === 0
      ? 'no findings'
      : counts.map((c) => `${c.count} ${c.severity.toLowerCase()}`).join(', ');
  const headline = `${repo}: ${summary}`;
  const lines = [...findings]
    .sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity))
    .map((f) => `- [${f.severity}] ${f.file}:${f.line} ${f.title}`);
  const body = [`# ${headline}`, `Generated ${createdAt.slice(0, 16).replace('T', ' ')} UTC`, '', ...lines].join('\n');
  return { id: `run_${randomUUID()}`, createdAt, headline, body };
}

export function isStale(report: RunReport): boolean {
  return Date.now() - Date.parse(report.createdAt) > DAY;
}

export function ageLabel(report: RunReport): string {
  const age = Date.now() - Date.parse(report.createdAt);
  if (age < MINUTE) return 'just now';
  if (age < HOUR) return `${Math.floor(age / MINUTE)} min ago`;
  if (age < DAY) return `${Math.floor(age / HOUR)} h ago`;
  return `${Math.floor(age / DAY)} d ago`;
}
