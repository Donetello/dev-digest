import { z } from 'zod';
import type { OnboardingReason, OnboardingTour } from '@devdigest/shared';
import type { TourFacts } from './facts.js';

/**
 * What is taken from the model's answer (AC-36 to AC-40) and the tour made of facts and answer. Pure.
 * The schema has no maximum lengths: the texts are cut here, never rejected (A-19).
 */

export const TOUR_SCHEMA_NAME = 'OnboardingTour';

export const TourAnswer = z.object({
  overview: z.string().trim().min(1),
  files: z.array(z.object({ path: z.string(), why: z.string() })),
  tasks: z.array(z.object({ scope: z.string(), title: z.string(), complexity: z.enum(['low', 'medium']) })),
});
export type TourAnswer = z.infer<typeof TourAnswer>;

export interface TourMeta {
  commit: string;
  generatedAt: string;
}

export const MAX_OVERVIEW = 1500;
export const MAX_WHY = 160;
export const MAX_TITLE = 80;

const HIGH_SURROGATE = /[\uD800-\uDBFF]$/;

/** At most `max` UTF-16 units; a longer text ends with "…" and is never cut inside a surrogate pair (AC-40). */
export function cutText(text: string, max: number): string {
  if (text.length <= max) return text;
  let head = text.slice(0, max - 1);
  if (HIGH_SURROGATE.test(head)) head = head.slice(0, -1);
  return `${head}…`;
}

/** The scope the model sees and answers with: `path:line` or `path`. */
export function taskScope(task: { path: string; line: number | null }): string {
  return task.line === null ? task.path : `${task.path}:${task.line}`;
}

/** The files of the overview that are inline code and files of the commit (AC-39), once each, in order. */
function linkedPaths(overview: string, treeFiles: ReadonlySet<string>): string[] {
  const found: string[] = [];
  for (const m of overview.matchAll(/`([^`\n]+)`/g)) {
    const path = m[1]!;
    if (treeFiles.has(path) && !found.includes(path)) found.push(path);
  }
  return found;
}

function base(facts: TourFacts, meta: TourMeta) {
  return {
    basis: facts.basis,
    main_language: facts.mainLanguage,
    commit: meta.commit,
    generated_at: meta.generatedAt,
    files_indexed: facts.filesIndexed,
    files_total: facts.filesTotal,
    tree_files: facts.treeFiles,
    run_steps: facts.runSteps.map((s) => ({ command: s.command, comment: s.comment })),
    readme_path: facts.readmePath,
  };
}

function firstTasks(facts: TourFacts, titles: Map<string, { title: string; complexity: 'low' | 'medium' }>): OnboardingTour['first_tasks'] {
  return facts.firstTasks.map((t) => {
    const given = titles.get(taskScope(t));
    return { title: given?.title ?? t.title, path: t.path, line: t.line, complexity: given?.complexity ?? null };
  });
}

/** A tour of facts alone: five cards, no overview (AC-41). */
export function asSkeleton(facts: TourFacts, reason: OnboardingReason, meta: TourMeta): OnboardingTour {
  return {
    ...base(facts, meta),
    kind: 'skeleton',
    skeleton_reason: reason,
    architecture: { overview: null, stack: facts.stack, nodes: facts.nodes, edges: facts.edges, linked_paths: [] },
    critical_paths: facts.criticalPaths.map((p) => ({ path: p.path, why: p.why })),
    reading_path: facts.readingPath.map((p) => ({ path: p.path, why: p.why })),
    first_tasks: firstTasks(facts, new Map()),
  };
}

/** The full tour: facts, with the words of a valid answer where it has them (AC-36 to AC-40). */
export function withAnswer(facts: TourFacts, answer: TourAnswer, treeFiles: readonly string[], meta: TourMeta): OnboardingTour {
  const known = new Set([...facts.criticalPaths, ...facts.readingPath].map((p) => p.path));
  const why = new Map<string, string>();
  for (const f of answer.files) {
    const text = f.why.trim();
    if (known.has(f.path) && !why.has(f.path) && text.length > 0) why.set(f.path, cutText(text, MAX_WHY));
  }
  const scopes = new Set(facts.firstTasks.map(taskScope));
  const titles = new Map<string, { title: string; complexity: 'low' | 'medium' }>();
  for (const t of answer.tasks) {
    if (!scopes.has(t.scope) || titles.has(t.scope)) continue;
    const title = t.title.trim();
    titles.set(t.scope, { title: title.length > 0 ? cutText(title, MAX_TITLE) : '', complexity: t.complexity });
  }
  for (const t of facts.firstTasks) {
    const given = titles.get(taskScope(t));
    if (given && given.title === '') given.title = t.title;
  }
  const overview = cutText(answer.overview, MAX_OVERVIEW);
  const explained = (p: { path: string; why: string }) => ({ path: p.path, why: why.get(p.path) ?? p.why });
  return {
    ...base(facts, meta),
    kind: 'full',
    skeleton_reason: null,
    architecture: {
      overview,
      stack: facts.stack,
      nodes: facts.nodes,
      edges: facts.edges,
      linked_paths: linkedPaths(overview, new Set(treeFiles)),
    },
    critical_paths: facts.criticalPaths.map(explained),
    reading_path: facts.readingPath.map(explained),
    first_tasks: firstTasks(facts, titles),
  };
}
