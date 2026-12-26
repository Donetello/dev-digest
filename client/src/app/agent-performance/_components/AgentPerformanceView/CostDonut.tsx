/* CostDonut — how the total cost splits, with the total in the middle and every amount in the legend.
   When the parts differ in where their cost comes from, the legend says it for each. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { PerfCostSegment } from "@devdigest/shared";
import { performanceStyles as s, SourceBadge } from "@/components/performance";
import { formatRunCost } from "@/lib/format-run";
import { useTheme } from "@/lib/theme";
import { donutParts, OTHER } from "./helpers";

/* Eight hues checked for color blindness and contrast on both card backgrounds, in this order. */
const COLORS = {
  dark: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"],
  light: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"],
} as const;

const SIZE = 132;
const RING = 20;
const RADIUS = (SIZE - RING) / 2;
const LENGTH = 2 * Math.PI * RADIUS;
const GAP = 2;

export function CostDonut({
  title,
  total,
  segments,
  order,
  unknown,
}: {
  title: string;
  total: number;
  segments: PerfCostSegment[];
  order: string[];
  unknown: string;
}) {
  const t = useTranslations("agentPerformance.breakdown");
  const { theme } = useTheme();
  const titleId = React.useId();
  const parts = donutParts(segments, order).map((p) => ({
    ...p,
    name: p.key === OTHER ? t("other") : (p.label ?? unknown),
    fill: p.color === null ? "var(--text-muted)" : COLORS[theme][p.color],
  }));
  const drawn = parts.filter((p) => p.cost > 0);
  // One tag in the section title is enough while all parts have the same source.
  const mixed = new Set(parts.map((p) => p.source)).size > 1 || parts.some((p) => p.source === "mixed");
  const gap = drawn.length > 1 ? GAP : 0;
  const arcs = drawn.map((p, i) => ({
    ...p,
    start: (drawn.slice(0, i).reduce((sum, x) => sum + x.cost, 0) / total) * LENGTH,
    // A tiny part stays visible as a hairline.
    length: Math.max((p.cost / total) * LENGTH - gap, 1),
  }));

  return (
    <div style={s.panel}>
      <div id={titleId} style={s.panelTitle}>
        {title}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 24, flexWrap: "wrap" }}>
        <div style={{ position: "relative", width: SIZE, height: SIZE, flexShrink: 0 }}>
          <svg aria-hidden width={SIZE} height={SIZE} style={{ transform: "rotate(-90deg)" }}>
            <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke="var(--bg-hover)" strokeWidth={arcs.length ? 0 : RING} />
            {arcs.map((a) => (
              <circle
                key={a.key}
                cx={SIZE / 2}
                cy={SIZE / 2}
                r={RADIUS}
                fill="none"
                stroke={a.fill}
                strokeWidth={RING}
                strokeDasharray={`${a.length} ${LENGTH - a.length}`}
                strokeDashoffset={-a.start}
              >
                <title>{`${a.name}: ${formatRunCost(a.cost)}`}</title>
              </circle>
            ))}
          </svg>
          <div style={{ position: "absolute", inset: 0, display: "grid", placeContent: "center", textAlign: "center", pointerEvents: "none" }}>
            <span className="tnum" style={{ fontSize: 15, fontWeight: 700 }}>
              {formatRunCost(total)}
            </span>
            <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>{t("total")}</span>
          </div>
        </div>
        <ul aria-labelledby={titleId} style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8, flex: 1, minWidth: 180 }}>
          {parts.map((p) => (
            <li key={p.key} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13 }}>
              <span aria-hidden style={{ width: 9, height: 9, borderRadius: 2, background: p.fill, flexShrink: 0 }} />
              <span style={{ flex: 1, minWidth: 0, color: "var(--text-secondary)", overflowWrap: "anywhere" }}>{p.name}</span>
              {mixed && <SourceBadge kind={p.source} />}
              <span className="tnum" style={{ fontWeight: 600 }}>
                {formatRunCost(p.cost)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
