/* CodeLine — one rendered diff line: gutter number, +/- sign, text, plus the
   hover "+" affordance, any anchored comment threads, and an inline composer. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { commentTargetFor, type CommentThread, type DiffCommentApi, cs } from "../comments";
import { Icon } from "@devdigest/ui";
import { type DiffFinding, type Line } from "../helpers";
import { s, lineRowFor, lineSignFor } from "../styles";
import { CommentThreadView } from "../CommentThreadView";
import { InlineComposer } from "../InlineComposer";

export function CodeLine({
  ln,
  path,
  threads,
  commenting,
  finding = null,
  findingLabel = true,
  isTarget = false,
  children,
}: {
  /** The line the user came to from the PR brief: marked once, for about 2 seconds. */
  isTarget?: boolean;
  ln: Line;
  path: string;
  threads: CommentThread[];
  commenting?: DiffCommentApi;
  /** The most severe review finding on this line: 3px severity bar + label. */
  finding?: DiffFinding | null;
  /** Show the label (false on the following lines of the same finding: the bar alone continues). */
  findingLabel?: boolean;
  /** Slot under the line, before the GitHub threads (finding cards). */
  children?: React.ReactNode;
}) {
  const t = useTranslations("shell");
  const [hover, setHover] = React.useState(false);
  const [composing, setComposing] = React.useState(false);

  if (ln.kind === "hunk") {
    return (
      <div className="mono" style={s.hunk}>
        {ln.text}
      </div>
    );
  }

  const sign = ln.kind === "add" ? "+" : ln.kind === "del" ? "−" : "";
  const target = commenting?.canComment ? commentTargetFor(ln) : null;
  const showAdd = hover && !!target && !composing;

  return (
    <div
      style={cs.rowWrap}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <div
        className={isTarget ? "brief-target-line" : undefined}
        data-brief-target-line={isTarget ? "true" : undefined}
        style={{ ...lineRowFor(ln.kind), position: "relative" }}
      >
        {finding && <span title={finding.title} style={s.findingBar(finding.color)} />}
        <span className="mono tnum" style={{ ...s.lineNo, position: "relative" }}>
          {showAdd && target && (
            <button
              type="button"
              title={t("diffViewer.addComment")}
              aria-label={t("diffViewer.addComment")}
              onClick={() => setComposing(true)}
              style={cs.addBtn}
            >
              +
            </button>
          )}
          {ln.newNo ?? ln.oldNo ?? ""}
        </span>
        <span className="mono" style={lineSignFor(ln.kind)}>
          {sign}
        </span>
        <span className="mono" style={s.lineText}>
          {ln.text || " "}
        </span>
        {finding && findingLabel && <FindingLabel finding={finding} />}
      </div>

      {children}

      {commenting &&
        commenting.showComments &&
        threads.map((th) => (
          <CommentThreadView key={th.rootId} thread={th} commenting={commenting} path={path} />
        ))}

      {commenting && composing && target && (
        <InlineComposer
          commenting={commenting}
          path={path}
          line={target.line}
          side={target.side}
          onClose={() => setComposing(false)}
        />
      )}
    </div>
  );
}

/** Severity icon + short label at the end of a line that carries a finding. */
function FindingLabel({ finding }: { finding: DiffFinding }) {
  const I = Icon[finding.icon];
  return (
    <span style={s.findingLabel(finding.color)}>
      <I size={11} />
      {finding.label}
    </span>
  );
}
