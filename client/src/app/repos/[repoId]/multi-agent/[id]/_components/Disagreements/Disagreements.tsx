/* Disagreements — "Where agents disagree", below both views (ui.md, section 4). The server has
   ordered and titled the locations; this block only shows them. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { MultiAgentRun } from "@devdigest/shared";
import { LocationCard } from "./LocationCard";
import { s } from "./styles";

export function Disagreements({
  run,
  onOpenFinding,
}: {
  run: MultiAgentRun;
  onOpenFinding: (runId: string, findingId: string) => void;
}) {
  const t = useTranslations("multiAgent");
  const [onlyConflicts, setOnlyConflicts] = React.useState(false);
  const titleId = React.useId();

  const running = run.columns.some((c) => c.status === "running");
  const finished = run.columns.some((c) => c.status !== "running");
  const withResult = run.columns.filter((c) => c.status === "done" && c.findings !== null).length;
  const shown = run.locations.filter((l) => !onlyConflicts || l.is_conflict);

  let note: string | null = null;
  if (!finished) note = t("conflicts.waiting");
  else if (!running && withResult < 2) note = t("conflicts.needsTwo");
  else if (run.locations.length === 0) note = running ? t("conflicts.waiting") : t("conflicts.nothingFlagged");

  return (
    <section style={s.root} aria-labelledby={titleId}>
      <div style={s.head}>
        <h2 id={titleId} style={s.title}>
          {t("conflicts.title")}
        </h2>
        <button
          type="button"
          role="switch"
          aria-checked={onlyConflicts}
          style={s.switch}
          onClick={() => setOnlyConflicts((v) => !v)}
        >
          {t("conflicts.onlyConflicts")}
          <span aria-hidden style={s.track(onlyConflicts)}>
            <span style={s.thumb(onlyConflicts)} />
          </span>
        </button>
      </div>

      {note && <p style={s.note}>{note}</p>}
      {finished && run.locations.length > 0 && shown.length === 0 && (
        <div style={s.empty}>
          <p style={s.note}>{t("conflicts.empty")}</p>
          <button type="button" style={s.linkButton} onClick={() => setOnlyConflicts(false)}>
            {t("conflicts.showAll")}
          </button>
        </div>
      )}
      {finished && (
        <div style={s.list}>
          {shown.map((location) => (
            <LocationCard
              key={`${location.file}:${location.start_line}-${location.end_line}:${location.title}`}
              location={location}
              run={run}
              onOpenFinding={onOpenFinding}
            />
          ))}
        </div>
      )}
    </section>
  );
}
