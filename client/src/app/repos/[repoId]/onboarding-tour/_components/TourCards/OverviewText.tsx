/* OverviewText — the overview of the model: paragraphs, bold and inline code. Only inline code that equals
   a path in `linkedPaths` becomes a link (AC-39); a folder and everything else stays plain text. */
import React from "react";
import { parseOverview } from "../../overview";
import { FileLink } from "./FileLink";
import { s } from "./styles";

interface OverviewTextProps {
  overview: string;
  linkedPaths: readonly string[];
  repoFullName: string;
  commit: string;
}

export function OverviewText({ overview, linkedPaths, repoFullName, commit }: OverviewTextProps) {
  const linked = new Set(linkedPaths);
  return (
    <>
      {parseOverview(overview).map((paragraph, i) => (
        <p key={i} style={s.text}>
          {paragraph.map((seg, j) => {
            if (seg.kind === "bold") return <strong key={j}>{seg.text}</strong>;
            if (seg.kind === "text") return <React.Fragment key={j}>{seg.text}</React.Fragment>;
            if (linked.has(seg.text)) {
              return (
                <FileLink key={j} repoFullName={repoFullName} commit={commit} path={seg.text} className="mono" style={{ color: "var(--accent-text)" }} />
              );
            }
            return (
              <code key={j} className="mono">
                {seg.text}
              </code>
            );
          })}
        </p>
      ))}
    </>
  );
}
