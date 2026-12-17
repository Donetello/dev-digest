import { describe, it, expect } from 'vitest';
import { buildTourMessages } from '../src/modules/onboarding-tour/domain/prompt.js';
import type { TourFacts } from '../src/modules/onboarding-tour/domain/facts.js';

/** The request names the ends of an arrow by their labels, never by an internal id. */

const facts = (): TourFacts => ({
  basis: 'import_graph',
  mainLanguage: 'JavaScript/TypeScript',
  filesIndexed: 3,
  filesTotal: 3,
  treeFiles: 3,
  stack: [],
  nodes: [
    { id: 'a1', label: 'Web app', kind: 'area' },
    { id: 'a2', label: 'API server', kind: 'area' },
  ],
  edges: [{ from: 'a1', to: 'a2' }],
  criticalPaths: [],
  readingPath: [],
  runSteps: [],
  readmePath: null,
  firstTasks: [],
});

describe('buildTourMessages, diagram edges', () => {
  it('expresses an edge with the labels of its ends and sends no internal id', () => {
    const user = buildTourMessages(facts(), null).find((m) => m.role === 'user')!.content;
    expect(user).toContain('"diagram_edges":[{"from":"Web app","to":"API server"}]');
    expect(user).not.toContain('a1');
    expect(user).not.toContain('a2');
  });
});
