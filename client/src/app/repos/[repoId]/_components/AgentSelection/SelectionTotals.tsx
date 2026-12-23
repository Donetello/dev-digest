"use client";

import { useTranslations } from "next-intl";
import type { AgentRunEstimate } from "@devdigest/shared";
import { formatRunCost, formatRunDuration } from "@/lib/format-run";
import { selectionTotals } from "./helpers";

/** Estimated time and cost of the checked agents; nothing when none is checked. */
export function SelectionTotals({
  checkedIds,
  estimates,
}: {
  checkedIds: string[];
  estimates: AgentRunEstimate[] | undefined;
}) {
  const t = useTranslations("multiAgent");
  if (checkedIds.length === 0) return null;
  const { durationMs, costUsd, withoutHistory } = selectionTotals(checkedIds, estimates);
  const parts =
    durationMs == null && costUsd == null
      ? [t("totals.none")]
      : [
          t("totals.summary", { duration: formatRunDuration(durationMs), cost: formatRunCost(costUsd) }),
          ...(withoutHistory > 0 ? [t("totals.noHistory", { count: withoutHistory })] : []),
        ];
  return <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>{parts.join(" · ")}</span>;
}
