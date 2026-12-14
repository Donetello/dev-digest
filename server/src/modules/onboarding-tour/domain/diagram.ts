import type { ComposeService } from './commands.js';
import { byPath, inTree, isSupporting, languageOf } from './tree.js';

/** F-11: the architecture diagram, from folders and compose services. Pure; no I/O. */

export interface DiagramNode {
  id: string;
  label: string;
  kind: 'area' | 'service';
}

export interface DiagramEdge {
  from: string;
  to: string;
}

const MAX_AREAS = 8;
const MAX_SERVICES = 4;
const MAX_ARROWS = 16;
const ROOT_AREA = '(root)';

/** An area is the first two folders of a path; files higher up belong to their folder, files of the root to "(root)". */
export function areaOf(path: string): string {
  const parts = path.split('/');
  parts.pop();
  return parts.length === 0 ? ROOT_AREA : parts.slice(0, 2).join('/');
}

export function buildDiagram(input: {
  paths: readonly string[];
  mainLanguage: string | null;
  /** Import links between files of the tree; empty without an import graph (only boxes then). */
  edges: readonly { from: string; to: string }[];
  services: readonly ComposeService[];
}): { nodes: DiagramNode[]; edges: DiagramEdge[] } {
  const counts = new Map<string, number>();
  if (input.mainLanguage !== null) {
    for (const path of input.paths) {
      if (!inTree(path) || isSupporting(path) || languageOf(path) !== input.mainLanguage) continue;
      const area = areaOf(path);
      counts.set(area, (counts.get(area) ?? 0) + 1);
    }
  }
  const areas = [...counts]
    .sort((a, b) => b[1] - a[1] || byPath(a[0], b[0]))
    .slice(0, MAX_AREAS)
    .map(([name]) => name);
  const areaId = new Map(areas.map((name, i) => [name, `a${i + 1}`] as const));

  const services: ComposeService[] = [];
  for (const s of input.services) {
    if (services.length >= MAX_SERVICES) break;
    if (!services.some((x) => x.name === s.name)) services.push(s);
  }
  const serviceId = new Map(services.map((s, i) => [s.name, `s${i + 1}`] as const));

  // Fewer than 2 boxes: no diagram at all (A-14).
  if (areas.length + services.length < 2) return { nodes: [], edges: [] };

  const nodes: DiagramNode[] = [
    ...areas.map((name): DiagramNode => ({ id: areaId.get(name)!, label: name, kind: 'area' })),
    ...services.map((s): DiagramNode => ({ id: serviceId.get(s.name)!, label: s.name, kind: 'service' })),
  ];

  const pairs = new Map<string, { from: string; to: string; n: number }>();
  for (const e of input.edges) {
    if (isSupporting(e.from) || isSupporting(e.to)) continue;
    const from = areaId.get(areaOf(e.from));
    const to = areaId.get(areaOf(e.to));
    if (!from || !to || from === to) continue;
    const key = `${from}>${to}`;
    const pair = pairs.get(key) ?? { from, to, n: 0 };
    pair.n += 1;
    pairs.set(key, pair);
  }
  const arrows: DiagramEdge[] = [...pairs.values()]
    .sort((a, b) => b.n - a.n || byPath(a.from, b.from) || byPath(a.to, b.to))
    .slice(0, MAX_ARROWS)
    .map(({ from, to }) => ({ from, to }));

  for (const s of services) {
    for (const dep of s.dependsOn) {
      const from = serviceId.get(s.name)!;
      const to = serviceId.get(dep);
      if (!to || to === from || arrows.some((a) => a.from === from && a.to === to)) continue;
      arrows.push({ from, to });
    }
  }
  return { nodes, edges: arrows };
}
