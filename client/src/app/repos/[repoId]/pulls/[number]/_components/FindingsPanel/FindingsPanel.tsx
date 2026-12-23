/* FindingsPanel — the plain FindingCard list of ONE review run (design: the run card
   holds the verdict block + this list; the filter bar is shared by the whole tab, see
   FindingsFilterBar). Applies the tab's filter, handles j/k navigation and the a/d
   accept/dismiss shortcuts. Keyboard shortcuts go to one panel at a time (the active
   one), since a page can show several. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { EmptyState } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import { FindingCard } from "../../../../_components/FindingCard";
import { useFindingAction } from "../../../../../../../lib/hooks/reviews";
import { isTextInput } from "@/lib/is-text-input";
import { KEY_TO_ACTION } from "./constants";
import { useActivePanel } from "./activePanel";
import { DEFAULT_FINDINGS_FILTER, visibleFindings, type FindingsFilter } from "./helpers";
import { s } from "./styles";

export function FindingsPanel({
  findings,
  prId,
  filter = DEFAULT_FINDINGS_FILTER,
}: {
  findings: FindingRecord[];
  prId: string;
  /** The tab's shared filter; everything is shown when omitted. */
  filter?: FindingsFilter;
}) {
  const t = useTranslations("prReview");
  const action = useFindingAction();
  const [focusIdx, setFocusIdx] = React.useState(0);
  const { isActive, activate } = useActivePanel();

  const shown = React.useMemo(() => visibleFindings(findings, filter), [findings, filter]);
  React.useEffect(() => setFocusIdx(0), [filter]);

  // j/k navigation + a/d shortcuts on the focused finding (keyboard).
  // The listener is page-wide, so only the ACTIVE panel reacts (see activePanel.ts)
  // and browser chords (Ctrl+A, Cmd+D, …) are left alone.
  React.useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!isActive) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTextInput(e.target)) return;
      if (e.key === "j") setFocusIdx((i) => Math.min(i + 1, shown.length - 1));
      else if (e.key === "k") setFocusIdx((i) => Math.max(i - 1, 0));
      else if (KEY_TO_ACTION[e.key] && shown[focusIdx]) {
        action.mutate({ findingId: shown[focusIdx]!.id, action: KEY_TO_ACTION[e.key]!, prId });
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [shown, focusIdx, action, prId, isActive]);

  return (
    <div onPointerDownCapture={activate} onFocusCapture={activate} style={s.list}>
      {shown.length === 0 ? (
        <EmptyState icon="Filter" title={t("panel.noMatchTitle")} body={t("panel.noMatchBody")} />
      ) : (
        shown.map((f, i) => (
          <FindingCard
            key={f.id}
            f={f}
            focused={isActive && i === focusIdx}
            defaultExpanded={i === 0}
            pending={action.isPending}
            onAction={(act) => action.mutate({ findingId: f.id, action: act, prId })}
          />
        ))
      )}
    </div>
  );
}
