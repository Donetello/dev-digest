"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { AgentListItem, AgentRunEstimate } from "@devdigest/shared";
import { formatRunCost, formatRunDuration } from "@/lib/format-run";
import { s } from "./styles";

/** One checkbox row per agent: name, "disabled", estimate and description. */
export function AgentRows({
  agents,
  estimates,
  checked,
  locked,
  onToggle,
}: {
  agents: AgentListItem[];
  estimates: AgentRunEstimate[] | undefined;
  checked: string[];
  /** While a start is sent. */
  locked: boolean;
  onToggle: (id: string) => void;
}) {
  const t = useTranslations("multiAgent");
  const uid = React.useId();
  const byAgent = new Map((estimates ?? []).map((e) => [e.agent_id, e]));

  return agents.map((a) => {
    const isChecked = checked.includes(a.id);
    const e = byAgent.get(a.id);
    const estimate =
      e?.duration_ms == null && e?.cost_usd == null
        ? "—"
        : `${formatRunDuration(e.duration_ms)} · ${formatRunCost(e.cost_usd)}`;
    const id = (part: string) => `${uid}-${part}-${a.id}`;
    return (
      <label key={a.id} style={s.row(isChecked)}>
        <input
          type="checkbox"
          checked={isChecked}
          disabled={locked}
          onChange={() => onToggle(a.id)}
          aria-labelledby={id("name")}
          aria-describedby={`${id("off")} ${id("estimate")} ${id("text")}`}
        />
        <Icon.Cpu size={16} style={{ color: "var(--text-secondary)", flexShrink: 0 }} />
        <span style={s.rowText}>
          <span style={s.rowHead}>
            <span id={id("name")} style={s.name} title={a.name}>
              {a.name}
            </span>
            <span id={id("off")} style={s.muted}>
              {a.enabled ? "" : t("picker.disabled")}
            </span>
            <span id={id("estimate")} className="mono tnum" style={s.estimate}>
              {estimate}
            </span>
          </span>
          <span id={id("text")} style={s.muted}>
            {a.description || t("configure.noDescription")}
          </span>
        </span>
      </label>
    );
  });
}
