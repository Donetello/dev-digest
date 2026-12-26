/* CountBars — findings per severity or category: one hue, the number beside every bar. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { AgentStats } from "@devdigest/shared";
import { performanceStyles as s } from "@/components/performance";

export function CountBars({ title, counts }: { title: string; counts: AgentStats["findings_by_severity"] }) {
  const t = useTranslations("agentPerformance.stats");
  const titleId = React.useId();
  const max = Math.max(1, ...counts.map((c) => c.count));
  return (
    <div style={s.panel}>
      <div id={titleId} style={s.panelTitle}>
        {title}
      </div>
      {counts.length === 0 ? (
        <p style={s.muted}>{t("noFindings")}</p>
      ) : (
        <ul aria-labelledby={titleId} style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
          {counts.map((c) => (
            <li key={c.key} style={{ display: "grid", gridTemplateColumns: "110px 1fr 36px", alignItems: "center", gap: 12, fontSize: 13 }}>
              <span style={{ color: "var(--text-secondary)" }}>{c.key.toLowerCase()}</span>
              <span aria-hidden style={{ height: 8, borderRadius: 4, width: `${(c.count / max) * 100}%`, background: "var(--accent)" }} />
              <span className="tnum" style={{ textAlign: "right", fontWeight: 600 }}>
                {c.count}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
