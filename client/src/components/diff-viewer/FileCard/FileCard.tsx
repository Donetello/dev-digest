/* FileCard — one collapsible file in the diff: header (path, +/- stat, comment
   count) and, when open, its parsed lines plus any outdated comments. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { PrFile } from "@/lib/types";
import { AUTO_EXPAND_MAX_LINES } from "../constants";
import { findingsByLine, findingsForFile, parsePatch, type DiffFinding, type Line } from "../helpers";
import {
  buildThreads,
  keysForLine,
  lineKey,
  partitionThreads,
  type CommentThread,
  type DiffCommentApi,
} from "../comments";
import { partitionFindings, type DiffFindingApi } from "../findings";
import { s, chevronFor } from "../styles";
import { CodeLine } from "../CodeLine";
import { FindingCards } from "../FindingCards";
import { OutdatedComments } from "../OutdatedComments";

/** Threads anchored to a given parsed line (RIGHT=new, LEFT=old). */
function threadsForLine(ln: Line, matched: Map<string, CommentThread[]>): CommentThread[] {
  if (matched.size === 0) return [];
  const out: CommentThread[] = [];
  for (const key of keysForLine(ln)) {
    const list = matched.get(key);
    if (list) out.push(...list);
  }
  return out;
}

/** Finding cards anchored to a parsed line (new side only: added/context lines). */
function cardsForLine(ln: Line, byKey: Map<string, DiffFinding[]>): DiffFinding[] {
  if (byKey.size === 0 || (ln.kind !== "add" && ln.kind !== "ctx")) return [];
  const key = lineKey("RIGHT", ln.newNo);
  return (key && byKey.get(key)) || [];
}

export function FileCard({
  file,
  commenting,
  findings,
  findingCards,
}: {
  file: PrFile;
  commenting?: DiffCommentApi;
  /** Review findings of the PR (any file); this card keeps its own. */
  findings?: DiffFinding[];
  /** Slot for finding cards under their line / in the "outside the diff" block. */
  findingCards?: DiffFindingApi;
}) {
  const t = useTranslations("shell");
  const fileFindings = React.useMemo(() => findingsForFile(findings, file.path), [findings, file.path]);
  const hasFindings = fileFindings.length > 0;
  // Files with findings open by default; the rest by size (small diffs open).
  const [open, setOpen] = React.useState(
    () => hasFindings || (file.additions ?? 0) + (file.deletions ?? 0) <= AUTO_EXPAND_MAX_LINES,
  );
  // Findings can load after the diff: open the file once they arrive.
  React.useEffect(() => {
    if (hasFindings) setOpen(true);
  }, [hasFindings]);
  const lines = React.useMemo(() => parsePatch(file.patch), [file.patch]);
  const lineFindings = React.useMemo(() => findingsByLine(lines, fileFindings), [lines, fileFindings]);

  // Line keys this patch renders: anchors for both comment threads and finding cards.
  const renderedKeys = React.useMemo(() => {
    const keys = new Set<string>();
    for (const ln of lines) for (const k of keysForLine(ln)) keys.add(k);
    return keys;
  }, [lines]);

  // Group this file's comments into threads, then split into ones we can anchor
  // to a rendered line vs. "outdated" (GitHub dropped the line / it's not here).
  const comments = commenting?.comments;
  const { matched, outdated } = React.useMemo(() => {
    if (!comments) return { matched: new Map<string, CommentThread[]>(), outdated: [] };
    const fileThreads = buildThreads(comments.filter((c) => c.path === file.path));
    return partitionThreads(fileThreads, renderedKeys);
  }, [comments, file.path, renderedKeys]);

  // Finding cards: under their start line, or in the "outside the diff" block.
  const { byKey: cardsByKey, offDiff } = React.useMemo(
    () => partitionFindings(fileFindings, renderedKeys),
    [fileFindings, renderedKeys],
  );
  const showCards = !!findingCards?.showCards;

  const commentCount = commenting
    ? commenting.comments.filter((c) => c.path === file.path).length
    : 0;

  return (
    <div style={s.fileCard}>
      <div onClick={() => setOpen((o) => !o)} style={s.fileHeader}>
        <Icon.ChevronRight size={13} style={chevronFor(open)} />
        <Icon.FileText size={14} style={s.fileIcon} />
        <span className="mono" style={s.filePath}>
          {file.path}
        </span>
        {hasFindings && (
          <span
            data-testid="file-finding-dot"
            title={fileFindings.map((f) => f.title).join("\n")}
            style={s.findingDot(fileFindings[0]!.color)}
          />
        )}
        <span className="mono tnum" style={s.fileStat}>
          <span style={s.addText}>+{file.additions}</span>{" "}
          <span style={s.delText}>−{file.deletions}</span>
        </span>
        {commentCount > 0 && (
          <span
            style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--text-muted)" }}
          >
            <Icon.MessageSquare size={12} />
            {commentCount}
          </span>
        )}
      </div>
      {open && (
        <div style={s.fileBody}>
          {lines.length === 0 ? (
            <div style={s.noDiff}>{t("diffViewer.noDiffText")}</div>
          ) : (
            lines.map((ln, i) => (
              <CodeLine
                key={i}
                ln={ln}
                path={file.path}
                threads={threadsForLine(ln, matched)}
                finding={lineFindings[i]}
                findingLabel={lineFindings[i] !== lineFindings[i - 1]}
                commenting={commenting}
              >
                {showCards && findingCards && (
                  <FindingCards findings={cardsForLine(ln, cardsByKey)} api={findingCards} />
                )}
              </CodeLine>
            ))
          )}
          {showCards && findingCards && (
            <FindingCards
              findings={offDiff}
              api={findingCards}
              title={t("diffViewer.findingsOutsideDiff", { count: offDiff.length })}
            />
          )}
          {commenting && commenting.showComments && <OutdatedComments threads={outdated} />}
        </div>
      )}
    </div>
  );
}
