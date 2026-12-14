import { manifestPath, rootReadme, runSteps, stackOf, type ComposeService } from './commands.js';
import {
  EMPTY_GRAPH,
  chooseFromGraph,
  chooseSimple,
  cleanGraph,
  rankedByScore,
  type ChoiceGraph,
  type PathWithReason,
} from './choice.js';
import { buildDiagram } from './diagram.js';
import { commentTasks, missingFileTasks, selectTasks, untestedFiles, untestedTasks, type FirstTask } from './tasks.js';
import { JS_TS, byPath, coverage, inTree, isSupporting, languageOf, mainLanguage as mainLanguageOf } from './tree.js';

/**
 * The facts of a tour: everything that code, not the model, decides. Pure; no I/O. The same commit
 * always gives the same facts (equal scores are ordered by path).
 */

export interface GraphInput {
  ranks: Map<string, number>;
  edges: { from: string; to: string }[];
  routes: Map<string, number>;
  /** Files with a function or a class. */
  declaring: Set<string>;
  /** Commits that changed a file. */
  touches: Map<string, number>;
}

export interface FactsInput {
  paths: string[];
  basis: 'import_graph' | 'file_names' | 'none';
  graph: GraphInput;
  rootFiles: Map<string, string>;
  services: ComposeService[];
  /** Files searched for TODO (see `filesToSearch`). */
  texts: Map<string, string>;
}

export interface TourFacts {
  basis: FactsInput['basis'];
  mainLanguage: string | null;
  filesIndexed: number;
  filesTotal: number;
  treeFiles: number;
  stack: string[];
  nodes: { id: string; label: string; kind: 'area' | 'service' }[];
  edges: { from: string; to: string }[];
  criticalPaths: PathWithReason[];
  readingPath: PathWithReason[];
  runSteps: { command: string; comment: string | null }[];
  readmePath: string | null;
  firstTasks: FirstTask[];
}

const MAX_SEARCHED = 200;
const FIRST_BY_SCORE = 20;

/** AC-31, AC-32, AC-33: which rule the tour follows. */
export function basisOf(mainLanguage: string | null, graph: GraphInput): FactsInput['basis'] {
  if (mainLanguage !== JS_TS) return 'file_names';
  return graph.edges.length > 0 ? 'import_graph' : 'none';
}

interface Prepared {
  tree: string[];
  main: string | null;
  graph: ChoiceGraph;
  packageJson: string | undefined;
}

function prepare(input: Omit<FactsInput, 'texts'>): Prepared {
  const tree = [...new Set(input.paths.filter(inTree))].sort(byPath);
  const main = mainLanguageOf(tree);
  const graph = input.basis === 'import_graph' ? cleanGraph(new Set(tree), input.graph) : EMPTY_GRAPH;
  const packageJson = tree.includes('package.json') ? input.rootFiles.get('package.json') : undefined;
  return { tree, main, graph, packageJson };
}

/** The files F-12 kind 2 searches: the first 200 by score, or under the simple rule the files of the main language by path. */
function searchOrder(input: Omit<FactsInput, 'texts'>, p: Prepared): string[] {
  if (input.basis === 'import_graph') return rankedByScore(p.graph).slice(0, MAX_SEARCHED);
  return p.tree.filter((f) => !isSupporting(f) && p.main !== null && languageOf(f) === p.main).slice(0, MAX_SEARCHED);
}

/** The files whose text `buildFacts` wants in `texts` (F-12, kind 2). */
export function filesToSearch(input: Omit<FactsInput, 'texts'>): string[] {
  return searchOrder(input, prepare(input));
}

export function buildFacts(input: FactsInput): TourFacts {
  const p = prepare(input);
  const readme = rootReadme(p.tree);
  const manifest = manifestPath(p.tree, p.main);
  const cover = coverage(p.tree, input.graph.ranks.keys());
  const commandInput = { paths: p.tree, mainLanguage: p.main, files: input.rootFiles, services: input.services };

  let critical: PathWithReason[];
  let reading: PathWithReason[];
  let untestedPool: string[];
  let declaring: ReadonlySet<string> | null;
  if (input.basis === 'import_graph') {
    const choice = chooseFromGraph(p.tree, p.main, p.packageJson, p.graph);
    critical = choice.critical;
    reading = choice.reading;
    untestedPool = choice.scored.slice(0, FIRST_BY_SCORE);
    declaring = p.graph.declaring;
  } else {
    const simple = chooseSimple(p.tree, p.main, p.packageJson, readme, manifest);
    critical = simple.critical;
    reading = simple.reading;
    untestedPool = simple.entries;
    declaring = null;
  }

  const diagram = buildDiagram({
    paths: p.tree,
    mainLanguage: p.main,
    edges: input.basis === 'import_graph' ? p.graph.edges : [],
    services: input.services,
  });

  const untested = untestedTasks(untestedFiles(p.tree, untestedPool, declaring));
  const comments = commentTasks(searchOrder(input, p), input.texts);
  const missing = missingFileTasks(p.tree, input.rootFiles);

  return {
    basis: input.basis,
    mainLanguage: p.main,
    filesIndexed: cover.indexed,
    filesTotal: cover.total,
    treeFiles: p.tree.length,
    stack: stackOf(commandInput),
    nodes: diagram.nodes,
    edges: diagram.edges,
    criticalPaths: critical,
    readingPath: reading,
    runSteps: runSteps(commandInput),
    readmePath: readme,
    firstTasks: selectTasks(untested, comments, missing),
  };
}
