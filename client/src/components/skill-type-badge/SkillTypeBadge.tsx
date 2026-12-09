/* SkillTypeBadge — the coloured skill-type chip (+ the icon tile) shared by the
   Skills page and the agent editor's Skills tab. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { SkillType } from "@devdigest/shared";

/** One colour per skill type (from the Skills Lab design). */
export const SKILL_TYPE_COLOR: Record<SkillType, string> = {
  rubric: "#3b82f6",
  convention: "#10b981",
  security: "#ef4444",
  custom: "#999999",
};

export function SkillTypeBadge({ type }: { type: SkillType }) {
  const t = useTranslations("skills");
  const c = SKILL_TYPE_COLOR[type];
  return (
    <span
      style={{ fontSize: 10.5, fontWeight: 600, color: c, background: `${c}1a`, padding: "1px 7px", borderRadius: 4 }}
    >
      {t(`type.${type}`)}
    </span>
  );
}

export function SkillIcon({ type, size = 26 }: { type: SkillType; size?: number }) {
  const c = SKILL_TYPE_COLOR[type];
  return (
    <div
      aria-hidden
      style={{
        width: size,
        height: size,
        borderRadius: 7,
        background: `${c}1f`,
        color: c,
        display: "grid",
        placeItems: "center",
        flexShrink: 0,
      }}
    >
      <Icon.Sparkles size={Math.round(size * 0.55)} />
    </div>
  );
}
