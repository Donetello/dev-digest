/* FindingCards — a rail of finding cards (rendered by the caller) under a diff line,
   or, with a title, the "outside the diff" block at the end of a file. */
"use client";

import React from "react";
import { cs } from "../comments";
import type { DiffFindingApi } from "../findings";
import type { DiffFinding } from "../helpers";

export function FindingCards({
  findings,
  api,
  title,
}: {
  findings: DiffFinding[];
  api: DiffFindingApi;
  /** Heading of the "outside the diff" block; omitted for cards under a line. */
  title?: string;
}) {
  if (findings.length === 0) return null;
  return (
    <div style={title ? cs.outdatedWrap : cs.thread}>
      {title && <span style={cs.outdatedTitle}>{title}</span>}
      {findings.map((f) => (
        <React.Fragment key={f.id}>{api.renderCard(f.id)}</React.Fragment>
      ))}
    </div>
  );
}
