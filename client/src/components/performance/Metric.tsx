/* Metric — the pieces both performance screens show numbers with: a tile, the source of a cost, and an accept
   rate that never appears without its denominator. An unknown value is "—", never 0. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { PerfTotals } from "@devdigest/shared";
import { formatPct } from "@/components/eval/helpers";
import { formatRunCost } from "@/lib/format-run";
import { costKindOf, decidedOf, type CostKind } from "./helpers";
import { s } from "./styles";

export function Tile({ label, children, notes }: { label: string; children: React.ReactNode; notes?: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} style={s.tile}>
      <div aria-hidden style={s.tileLabel}>
        {label}
      </div>
      <div style={s.tileValue}>{children}</div>
      {notes && <div style={s.notes}>{notes}</div>}
    </div>
  );
}

/** "billed", "estimate" or "partly billed"; nothing when there is no cost to describe. */
export function CostSourceTag({ totals }: { totals: PerfTotals }) {
  const kind = costKindOf(totals);
  return kind === null ? null : <SourceBadge kind={kind} />;
}

/** "$0.04 billed · $0.01 estimated" as text: a tooltip is out of reach of a keyboard and of touch. */
export function CostSplit({ totals }: { totals: PerfTotals }) {
  const t = useTranslations("agentPerformance.cost");
  if (costKindOf(totals) !== "mixed") return null;
  return (
    <span className="tnum">
      {t("mixedTitle", {
        billed: formatRunCost(totals.billed_cost_usd),
        estimate: formatRunCost((totals.total_cost_usd ?? 0) - totals.billed_cost_usd),
      })}
    </span>
  );
}

export function SourceBadge({ kind }: { kind: CostKind }) {
  const t = useTranslations("agentPerformance.cost");
  const billed = kind === "billed";
  return (
    <span title={kind === "mixed" ? undefined : t(`${kind}Title`)}>
      <Badge color={billed ? "var(--ok)" : "var(--text-secondary)"} bg={billed ? "var(--ok-bg)" : "var(--bg-hover)"}>
        {t(kind)}
      </Badge>
    </span>
  );
}

/** "67% · 6 of 9 decided", marked when the sample is small; "—" without a decision. */
export function AcceptRate({ totals, minDecisions }: { totals: PerfTotals; minDecisions: number }) {
  return (
    <span style={s.inline}>
      <span className="tnum" style={{ fontWeight: 600 }}>
        {formatPct(totals.accept_rate)}
      </span>
      <AcceptNotes totals={totals} minDecisions={minDecisions} />
    </span>
  );
}

export function AcceptNotes({ totals, minDecisions }: { totals: PerfTotals; minDecisions: number }) {
  const t = useTranslations("agentPerformance.metric");
  if (totals.accept_rate === null) return null;
  return (
    <>
      <span className="tnum" style={s.muted}>
        {t("decided", { accepted: totals.accepted, decided: decidedOf(totals) })}
      </span>
      {totals.small_sample && (
        <span title={t("smallSampleTitle", { min: minDecisions })}>
          <Badge color="var(--warn)" bg="var(--warn-bg)">
            {t("smallSample")}
          </Badge>
        </span>
      )}
    </>
  );
}

/** What the number of runs hides: the ones that failed, were stopped, or ran in CI. */
export function RunNotes({ totals }: { totals: PerfTotals }) {
  const t = useTranslations("agentPerformance.metric");
  const parts = [
    totals.failed > 0 && t("failed", { count: totals.failed }),
    totals.cancelled > 0 && t("cancelled", { count: totals.cancelled }),
    totals.ci > 0 && t("ci", { count: totals.ci }),
  ].filter(Boolean);
  return parts.length === 0 ? null : <span>{parts.join(" · ")}</span>;
}

/** Runs that are in the count but not in the cost. */
export function WithoutCost({ totals }: { totals: PerfTotals }) {
  const t = useTranslations("agentPerformance.metric");
  const count = totals.runs - totals.runs_with_cost;
  return count === 0 ? null : <span>{t("withoutCost", { count })}</span>;
}

export function CostNote() {
  const t = useTranslations("agentPerformance.cost");
  return <p style={s.costNote}>{t("note")}</p>;
}
