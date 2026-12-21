/* MetricCards — Recall, Precision, Citation accuracy and Cases passed of the latest done full run, with the
   change in points against the previous one. The server defines every metric; this only shows them.
   Direction is an arrow and the word "pt", never colour alone. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Sparkline } from "@devdigest/ui";
import type { EvalRun } from "@devdigest/shared";
import { deltaPt, formatPct } from "../helpers";

type RatioKey = "recall" | "precision" | "grounding_pass_rate";

const CARDS: readonly { key: RatioKey; label: "recall" | "precision" | "citation" }[] = [
  { key: "recall", label: "recall" },
  { key: "precision", label: "precision" },
  { key: "grounding_pass_rate", label: "citation" },
];

export function MetricCards({
  latest,
  previous,
  spark,
}: {
  latest: EvalRun | null;
  previous: EvalRun | null;
  /** Runs for the sparklines, oldest first. */
  spark?: readonly EvalRun[];
}) {
  const t = useTranslations("eval");
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
      {CARDS.map(({ key, label }) => {
        const delta = latest && previous ? deltaPt(previous[key], latest[key]) : null;
        const points = (spark ?? []).map((r) => r[key]).filter((v): v is number => v != null);
        return (
          <div key={key} data-metric={key} style={card}>
            <div style={cardLabel}>{t(`common.metrics.${label}`)}</div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
              <span className="tnum" style={cardValue}>
                {formatPct(latest?.[key])}
              </span>
              {delta != null && <Delta points={delta} />}
            </div>
            {points.length >= 2 && (
              <div aria-hidden="true">
                <Sparkline data={points} />
              </div>
            )}
          </div>
        );
      })}
      <div data-metric="cases_passed" style={card}>
        <div style={cardLabel}>{t("common.metrics.casesPassed")}</div>
        <span className="tnum" style={cardValue}>
          {latest ? `${latest.cases_passed}/${latest.cases_total}` : "—"}
        </span>
      </div>
    </div>
  );
}

function Delta({ points }: { points: number }) {
  const t = useTranslations("eval");
  if (points === 0) return <span style={deltaStyle}>{t("common.noChange")}</span>;
  return (
    <span className="tnum" style={deltaStyle}>
      {points > 0 ? "↑" : "↓"}
      {Math.abs(points)} {t("common.pt")}
    </span>
  );
}

const card: React.CSSProperties = {
  display: "grid",
  gap: 6,
  padding: "12px 14px",
  borderRadius: 9,
  border: "1px solid var(--border)",
  background: "var(--bg-elevated)",
};
const cardLabel: React.CSSProperties = { fontSize: 12.5, fontWeight: 600, color: "var(--text-secondary)" };
const cardValue: React.CSSProperties = { fontSize: 24, fontWeight: 700, color: "var(--text-primary)" };
const deltaStyle: React.CSSProperties = { fontSize: 13, fontWeight: 600, color: "var(--text-primary)" };
