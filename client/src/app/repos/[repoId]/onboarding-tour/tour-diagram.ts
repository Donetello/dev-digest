/* tour-diagram.ts — the architecture diagram of a tour: the Mermaid source (rule L of ui.md section 4)
   and the same content as text lines for a screen reader (ui.md section 2).
   The contract has no kind on an edge: an arrow that touches a service is `depends_on`, the rest `imports`. */
import type { OnboardingEdge, OnboardingNode } from "@devdigest/shared";

export type ArrowKind = "imports" | "depends_on";
export interface DiagramArrow {
  from: string;
  to: string;
  kind: ArrowKind;
}

/** Fewer than two boxes make no diagram (A-14). */
const MIN_BOXES = 2;

/** Rule L: every character except letters, digits, space and `. _ - / ( )` becomes `_`. */
export function diagramLabel(label: string): string {
  return label.replace(/[^\p{L}\p{Nd} ._\-/()]/gu, "_");
}

function kindOf(from: OnboardingNode, to: OnboardingNode): ArrowKind {
  return from.kind === "service" || to.kind === "service" ? "depends_on" : "imports";
}

/** Edges whose two ends are boxes, in the order they came, with the boxes they join. */
function knownEdges(nodes: readonly OnboardingNode[], edges: readonly OnboardingEdge[]) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const out: { from: OnboardingNode; to: OnboardingNode }[] = [];
  for (const e of edges) {
    const from = byId.get(e.from);
    const to = byId.get(e.to);
    if (from && to) out.push({ from, to });
  }
  return out;
}

/** The Mermaid source without the fence, or null when there is no diagram. */
export function diagramSource(nodes: readonly OnboardingNode[], edges: readonly OnboardingEdge[]): string | null {
  if (nodes.length < MIN_BOXES) return null;
  const names = new Map(nodes.map((n, i) => [n.id, `n${i + 1}`]));
  const lines = ["flowchart LR"];
  nodes.forEach((n, i) => {
    const label = diagramLabel(n.label);
    lines.push(`  n${i + 1}${n.kind === "service" ? `[("${label}")]` : `["${label}"]`}`);
  });
  for (const { from, to } of knownEdges(nodes, edges)) {
    const arrow = kindOf(from, to) === "depends_on" ? "-.->" : "-->";
    lines.push(`  ${names.get(from.id)} ${arrow} ${names.get(to.id)}`);
  }
  return lines.join("\n");
}

/** The arrows with the labels of their ends, and the labels of the boxes that have no arrow. */
export function diagramLines(
  nodes: readonly OnboardingNode[],
  edges: readonly OnboardingEdge[],
): { arrows: DiagramArrow[]; alone: string[] } {
  const known = knownEdges(nodes, edges);
  const joined = new Set<string>();
  for (const { from, to } of known) {
    joined.add(from.id);
    joined.add(to.id);
  }
  return {
    arrows: known.map(({ from, to }) => ({ from: from.label, to: to.label, kind: kindOf(from, to) })),
    alone: nodes.filter((n) => !joined.has(n.id)).map((n) => n.label),
  };
}
