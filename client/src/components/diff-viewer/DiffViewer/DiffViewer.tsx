/* DiffViewer — basic GitHub-style unified diff viewer. Renders real PrFile.patch
   (unified-diff text from the F1 API) as a list of collapsible FileCards.
   Optional inline comments (Files changed tab): hover a line → "+" → comment,
   posted live to GitHub; existing GitHub review comments render inline. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { PrFile } from "@/lib/types";
import { type DiffCommentApi } from "../comments";
import { type DiffFindingApi } from "../findings";
import { type DiffFinding, type DiffTarget } from "../helpers";
import { s } from "../styles";
import { FileCard } from "../FileCard";

export function DiffViewer({
  files,
  commenting,
  findings,
  findingCards,
  target,
}: {
  /** The file (and line) to open, mark and scroll to; each new object is a new jump. */
  target?: DiffTarget | null;
  files: PrFile[];
  commenting?: DiffCommentApi;
  /** Review findings to mark in the diff (files with findings open by default). */
  findings?: DiffFinding[];
  /** Slot for finding cards under their line (rendered by the caller). */
  findingCards?: DiffFindingApi;
}) {
  const t = useTranslations("shell");
  if (!files || files.length === 0) {
    return <div style={s.empty}>{t("diffViewer.noChangedFiles")}</div>;
  }
  return (
    <div style={s.list}>
      {files.map((f) => (
        <FileCard
          key={f.path}
          file={f}
          commenting={commenting}
          findings={findings}
          findingCards={findingCards}
          target={target}
        />
      ))}
    </div>
  );
}
