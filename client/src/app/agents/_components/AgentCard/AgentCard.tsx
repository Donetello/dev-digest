/* AgentCard — model chip, skills count, enabled toggle (design components2).
   Deleting lives in the editor's Config tab, not on the card. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, Badge, Toggle } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { modelColor } from "./helpers";
import { s } from "./styles";

export function AgentCard({
  ag,
  active,
  skillCount,
  onClick,
  onToggle,
}: {
  ag: Agent;
  active?: boolean;
  skillCount?: number;
  onClick?: () => void;
  onToggle?: (enabled: boolean) => void;
}) {
  const t = useTranslations("agents");
  const color = modelColor(ag.model);
  return (
    <div onClick={onClick} style={s.card(!!active, ag.enabled)}>
      <div style={s.headerRow}>
        <div style={s.iconBox}>
          <Icon.Cpu size={15} />
        </div>
        {/* The name is the accessible control; a click anywhere on the card selects it too. */}
        <button
          type="button"
          aria-current={active ? "true" : undefined}
          onClick={(e) => {
            e.stopPropagation();
            onClick?.();
          }}
          style={s.name}
        >
          {ag.name}
        </button>
        {onToggle && (
          <label onClick={(e) => e.stopPropagation()} style={s.switchLabel}>
            <span style={s.visuallyHidden}>{t("card.toggleLabel", { name: ag.name })}</span>
            <Toggle on={ag.enabled} onChange={onToggle} size={14} />
          </label>
        )}
      </div>
      <div style={s.description}>{ag.description || t("card.noDescription")}</div>
      <div style={s.metaRow}>
        <span className="mono" style={s.modelChip(color)}>
          {ag.model}
        </span>
        {skillCount != null && (
          <Badge color="var(--text-secondary)" icon="Sparkles">
            {t("card.skillCount", { count: skillCount })}
          </Badge>
        )}
      </div>
    </div>
  );
}
