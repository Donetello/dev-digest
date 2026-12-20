/* DiffPreview — a read-only view of a case's diff with new-side line numbers. Every hunk line (added or
   context) covered by an expectation of its file carries the word "find" or "no flag" and a tint
   (AC-92). The diff is untrusted: every line is plain text. It scrolls inside, by keyboard too. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { EvalExpectationInput } from "@devdigest/shared";
import { parseCaseDiff, type CaseDiffLine } from "../case-diff";
import { marksFor, type CaseDiffMark } from "./helpers";

const TINT: Record<CaseDiffMark, string> = { find: "var(--ok-bg)", no_flag: "var(--warn-bg)" };

function lineBackground(line: CaseDiffLine, marks: CaseDiffMark[]): string | undefined {
  if (marks.length > 0) return TINT[marks[0]!];
  if (line.kind === "hunk") return "var(--bg-hover)";
  return undefined;
}

export function DiffPreview({
  diff,
  expectations,
  maxHeight = 320,
}: {
  diff: string;
  expectations: readonly EvalExpectationInput[];
  maxHeight?: number;
}) {
  const t = useTranslations("eval");
  const files = React.useMemo(() => parseCaseDiff(diff), [diff]);

  return (
    <div
      role="region"
      aria-label={t("common.diffPreview.label")}
      tabIndex={0} // a scroll area must be reachable by keyboard
      style={{
        maxHeight,
        overflow: "auto",
        border: "1px solid var(--border-strong)",
        borderRadius: 7,
        background: "var(--bg-surface)",
        fontSize: 12.5,
      }}
    >
      {files.length === 0 ? (
        <div style={{ padding: 12, color: "var(--text-secondary)" }}>{t("common.diffPreview.empty")}</div>
      ) : (
        files.map((file, fi) => (
          <div key={`${file.path}:${fi}`} role="table" aria-label={file.path}>
            <div
              role="row"
              className="mono"
              style={{
                padding: "6px 12px",
                fontWeight: 600,
                color: "var(--text-primary)",
                background: "var(--bg-elevated)",
                borderBottom: "1px solid var(--border)",
                position: "sticky",
                top: 0,
              }}
            >
              <span role="columnheader">▸ {file.path}</span>
            </div>
            {file.lines.map((line, li) => {
              const newNo = line.kind === "add" || line.kind === "ctx" ? line.newNo : undefined;
              const marks = newNo != null ? marksFor(file.path, newNo, expectations) : [];
              return (
                <div
                  key={li}
                  role="row"
                  className="mono"
                  style={{
                    display: "grid",
                    gridTemplateColumns: "48px minmax(0, 1fr) auto",
                    alignItems: "baseline",
                    background: lineBackground(line, marks),
                    color: "var(--text-primary)",
                  }}
                >
                  <span
                    role="cell"
                    className="tnum"
                    style={{ textAlign: "right", padding: "0 8px", color: "var(--text-secondary)", userSelect: "none" }}
                  >
                    {newNo ?? ""}
                  </span>
                  <span role="cell" style={{ whiteSpace: "pre", paddingRight: 12 }}>{line.text}</span>
                  <span role="cell" style={{ padding: "0 10px", fontWeight: 600, whiteSpace: "nowrap" }}>
                    {marks.map((m) => t(m === "find" ? "common.diffPreview.find" : "common.diffPreview.noFlag")).join(" · ")}
                  </span>
                </div>
              );
            })}
          </div>
        ))
      )}
    </div>
  );
}
