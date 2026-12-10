/* SmartDiffGroups — the PR's files grouped by role (core → tests → wiring → docs → boilerplate).
   A group header shows the role, what it holds, how many files have findings (only when > 0)
   and the file count; docs and boilerplate start collapsed. The file cards come from the caller. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { PrFile, SmartDiffRole } from "@devdigest/shared";
import { COLLAPSED_BY_DEFAULT, ROLE_COLOR, ROLE_DESCRIPTION_KEY, ROLE_LABEL_KEY } from "./constants";
import { s, chevronFor } from "./styles";

export interface SmartDiffFileGroup {
  role: SmartDiffRole;
  files: PrFile[];
  /** Files of this group that have findings (non-dismissed, newest review per agent). */
  filesWithFindings: number;
}

export function SmartDiffGroups({
  groups,
  showCounts,
  renderFiles,
}: {
  groups: SmartDiffFileGroup[];
  /** False before the first review: no `● N` on the headers. */
  showCounts: boolean;
  /** Slot: the file cards of one group (DiffTab passes a DiffViewer). Called only for expanded groups. */
  renderFiles: (files: PrFile[]) => React.ReactNode;
}) {
  return (
    <div style={s.list}>
      {groups.map((g) => (
        <RoleGroup key={g.role} group={g} showCounts={showCounts} renderFiles={renderFiles} />
      ))}
    </div>
  );
}

function RoleGroup({
  group,
  showCounts,
  renderFiles,
}: {
  group: SmartDiffFileGroup;
  showCounts: boolean;
  renderFiles: (files: PrFile[]) => React.ReactNode;
}) {
  const t = useTranslations("prReview");
  const [open, setOpen] = React.useState(!COLLAPSED_BY_DEFAULT.has(group.role));
  const withFindings = t("smartDiff.filesWithFindings", { count: group.filesWithFindings });

  return (
    <section style={s.group}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} style={s.header}>
        <Icon.ChevronRight size={13} style={chevronFor(open)} />
        <span aria-hidden style={s.square(ROLE_COLOR[group.role])} />
        <span style={s.label}>{t(ROLE_LABEL_KEY[group.role])}</span>
        <span style={s.description}>{t(ROLE_DESCRIPTION_KEY[group.role])}</span>
        {showCounts && group.filesWithFindings > 0 && (
          <span style={s.findingCount} title={withFindings} aria-label={withFindings}>
            <span aria-hidden>●</span>
            <span aria-hidden className="tnum">
              {group.filesWithFindings}
            </span>
          </span>
        )}
        <span className="tnum" style={s.filesCount}>
          {t("smartDiff.filesCount", { count: group.files.length })}
        </span>
      </button>
      {open && renderFiles(group.files)}
    </section>
  );
}
