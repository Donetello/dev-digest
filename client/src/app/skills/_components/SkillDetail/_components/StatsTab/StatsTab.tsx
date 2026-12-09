/* StatsTab — usage of a skill. "Used by" comes from agent_skills; pull rate,
   accept rate and findings need findings attributed to skills (milestone M5),
   so they show a dash until then. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { EmptyState, Icon } from "@devdigest/ui";
import type { SkillDetail } from "@devdigest/shared";
import { s } from "./styles";

export function StatsTab({ skill }: { skill: SkillDetail }) {
  const t = useTranslations("skills");
  const dash = t("card.none");
  const agentsTitleId = React.useId();
  if (skill.agents.length === 0) {
    return <EmptyState icon="BarChart" title={t("stats.emptyTitle")} body={t("stats.emptyBody")} />;
  }
  return (
    <div style={s.wrap}>
      <div style={s.tiles}>
        <Tile label={t("stats.usedBy")}>
          {skill.agents.length} <span style={s.unit}>{t("stats.agentsUnit", { count: skill.agents.length })}</span>
        </Tile>
        <Tile label={t("stats.pullFrequency")}>{dash}</Tile>
        <Tile label={t("stats.acceptRate")}>{dash}</Tile>
        <Tile label={t("stats.findings30d")}>{dash}</Tile>
      </div>

      <div style={s.panels}>
        <div style={s.panel}>
          <div id={agentsTitleId} style={s.panelTitle}>
            <Icon.Cpu size={13} />
            {t("stats.agentsUsing")}
          </div>
          <ul aria-labelledby={agentsTitleId} style={s.list}>
            {skill.agents.map((a) => (
              <li key={a.id} style={s.agent}>
                <Icon.Cpu size={14} style={s.agentIcon} />
                <span style={s.agentName}>{a.name}</span>
                <Link href={`/agents/${a.id}`} className="mono" style={s.open}>
                  {t("stats.open")}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div style={s.panel}>
          <div style={s.panelTitle}>
            <Icon.Tag size={13} />
            {t("stats.byCategory")}
          </div>
          <p style={s.empty}>{t("stats.noFindings")}</p>
        </div>
      </div>
    </div>
  );
}

/** One number tile; the label names the group for assistive tech. */
function Tile({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div role="group" aria-label={label} style={s.tile}>
      <div aria-hidden style={s.tileLabel}>
        {label}
      </div>
      <div style={s.tileValue}>{children}</div>
    </div>
  );
}
