/* SkillDetail — the right side of the Skills page: header (name, type,
   version, Run on evals → Evals tab) and the five tabs. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Tabs } from "@devdigest/ui";
import type { SkillDetail as SkillDetailDto } from "@devdigest/shared";
import { ContextTab } from "@/components/project-context";
import { SkillIcon, SkillTypeBadge } from "@/components/skill-type-badge";
import { SKILL_TABS, type SkillTab } from "../../constants";
import { ConfigTab } from "../ConfigTab";
import { PreviewTab } from "./_components/PreviewTab";
import { EvalsTab } from "./_components/EvalsTab";
import { StatsTab } from "./_components/StatsTab";
import { VersionsTab } from "./_components/VersionsTab";
import { s } from "./styles";

export function SkillDetail({
  skill,
  tab,
  onTabChange,
  enabled,
  onToggleEnabled,
}: {
  skill: SkillDetailDto;
  tab: SkillTab;
  onTabChange: (tab: SkillTab) => void;
  enabled: boolean;
  onToggleEnabled: (enabled: boolean) => void;
}) {
  const t = useTranslations("skills");
  const tabs = SKILL_TABS.map((key) => ({ key, label: t(`tabs.${key}`) }));

  return (
    <div style={s.wrap}>
      <div role="group" aria-label={skill.name} style={s.header}>
        <SkillIcon type={skill.type} size={24} />
        <h2 className="mono" style={s.name}>
          {skill.name}
        </h2>
        <SkillTypeBadge type={skill.type} />
        <Badge mono icon="GitCommit">{`v${skill.version}`}</Badge>
        {/* Evals for skills arrive in a later lab: for now the button opens the Evals tab (spec FR-8). */}
        <div style={s.runOnEvals}>
          <Button kind="secondary" size="sm" icon="Play" onClick={() => onTabChange("evals")}>
            {t("detail.runOnEvals")}
          </Button>
        </div>
      </div>
      <div style={s.tabs}>
        <Tabs tabs={tabs} value={tab} onChange={(k) => onTabChange(k as SkillTab)} pad="0 20px" />
      </div>
      <div style={s.body}>
        {/* Config stays mounted on other tabs so an unsaved draft is not lost;
            a save that bumps the version remounts it from the saved values. */}
        <div hidden={tab !== "config"}>
          <ConfigTab key={`${skill.id}:${skill.version}`} skill={skill} enabled={enabled} onToggleEnabled={onToggleEnabled} />
        </div>
        {tab === "context" && (
          <ContextTab
            key={skill.id}
            owner={{ kind: "skill", id: skill.id }}
            title={t("context.title")}
            intro={(repo) => t("context.intro", { repo })}
            badge={(attached) => t("context.badge", { attached })}
          />
        )}
        {tab === "preview" && <PreviewTab body={skill.body} />}
        {tab === "evals" && <EvalsTab />}
        {tab === "stats" && <StatsTab skill={skill} />}
        {tab === "versions" && <VersionsTab skill={skill} />}
      </div>
    </div>
  );
}
