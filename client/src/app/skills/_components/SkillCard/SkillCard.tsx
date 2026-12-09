/* SkillCard — one skill in the Skills list: icon, name, enable switch,
   one-line description, type + source, and the usage line.
   The name is the card's button (keyboard and screen readers); a click
   anywhere else on the card selects it too. The switch is a sibling of the
   button, never inside it, so it keeps its own role and keys. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, Toggle } from "@devdigest/ui";
import type { SkillListItem } from "@devdigest/shared";
import { SkillIcon, SkillTypeBadge } from "@/components/skill-type-badge";
import { acceptStyle, formatRate } from "./helpers";
import { s } from "./styles";

const SOURCE_ICON = {
  manual: "Edit",
  extracted: "Wrench",
  community: "Globe",
  imported_url: "Link",
  imported_file: "Upload",
} as const;

export function SkillCard({
  skill,
  enabled,
  selected,
  onSelect,
  onToggle,
}: {
  skill: SkillListItem;
  /** Shown state of the switch (may be optimistic). */
  enabled: boolean;
  selected: boolean;
  onSelect: () => void;
  onToggle: (enabled: boolean) => void;
}) {
  const t = useTranslations("skills");
  const sourceIcon = SOURCE_ICON[skill.source];
  const SourceIcon = Icon[sourceIcon];
  const pull = formatRate(skill.pull_rate) ?? t("card.none");
  const accept = formatRate(skill.accept_rate) ?? t("card.none");
  const style = { ...s.card, ...(selected ? s.cardSelected : {}), ...(enabled ? {} : s.cardDisabled) };

  return (
    // Mouse convenience only: the name button is the accessible control.
    <div onClick={onSelect} style={style}>
      <div style={s.head}>
        <SkillIcon type={skill.type} />
        <button
          type="button"
          className="mono"
          aria-current={selected ? "true" : undefined}
          onClick={(e) => {
            e.stopPropagation();
            onSelect();
          }}
          style={s.name}
        >
          {skill.name}
        </button>
        {/* The label names the switch; clicks on it must not select the card. */}
        <label onClick={(e) => e.stopPropagation()} style={s.switchLabel}>
          <span style={s.visuallyHidden}>{t("card.toggleLabel", { name: skill.name })}</span>
          <Toggle on={enabled} onChange={onToggle} size={16} />
        </label>
      </div>
      <div title={skill.description} style={s.description}>
        {skill.description}
      </div>
      <div style={s.meta}>
        <SkillTypeBadge type={skill.type} />
        <span style={s.source} data-source-icon={sourceIcon}>
          <SourceIcon size={11} />
          {t(`source.${skill.source}`)}
        </span>
        {skill.needs_vetting && <span style={s.vetting}>{t("card.needsVetting")}</span>}
      </div>
      {skill.agent_count > 0 && (
        <div style={s.usage}>
          <span>{t("card.agents", { count: skill.agent_count })}</span>
          <span>{t("card.pull", { value: pull })}</span>
          <span style={acceptStyle(skill.accept_rate)}>{t("card.accept", { value: accept })}</span>
        </div>
      )}
    </div>
  );
}
