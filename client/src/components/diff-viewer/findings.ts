/* Inline finding cards for the DiffViewer (Files changed tab).
   The viewer is shared and knows nothing about review routes: the caller renders
   the card of a finding through `renderCard`, the viewer only decides where it goes. */
import type React from "react";
import { lineKey } from "./comments";
import type { DiffFinding } from "./helpers";

/** Inline finding cards: the caller (a route) renders the card, so the viewer never imports route code. */
export interface DiffFindingApi {
  /** False hides the cards and the "outside the diff" block; bar, label and dots stay. */
  showCards: boolean;
  /** Render prop: the card of one finding (returns an element, e.g. <FindingCard/>). */
  renderCard: (findingId: string) => React.ReactNode;
}

/**
 * Findings anchored to a rendered new-side line (key `RIGHT:<startLine>`, same as `keysForLine`) vs. the rest.
 * Order inside a bucket follows the input (most severe first when it comes from `findingsForFile`).
 */
export function partitionFindings(
  fileFindings: DiffFinding[],
  renderedKeys: Set<string>,
): { byKey: Map<string, DiffFinding[]>; offDiff: DiffFinding[] } {
  const byKey = new Map<string, DiffFinding[]>();
  const offDiff: DiffFinding[] = [];
  for (const f of fileFindings) {
    const key = lineKey("RIGHT", f.startLine);
    if (key && renderedKeys.has(key)) {
      const list = byKey.get(key) ?? [];
      list.push(f);
      byKey.set(key, list);
    } else {
      offDiff.push(f);
    }
  }
  return { byKey, offDiff };
}
