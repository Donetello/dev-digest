/* LinkedSkillRow — one linked skill: drag grip, ↑/↓, name + type, the agent's
   switch and Unlink. The row itself is the drag source and the drop target. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Toggle } from "@devdigest/ui";
import { SkillTypeBadge } from "@/components/skill-type-badge";
import { isActive, type LinkedRow } from "../../helpers";
import { s } from "../../styles";

export function LinkedSkillRow({
  row,
  index,
  count,
  onMove,
  onToggle,
  onRemove,
  onDragStart,
  onDrop,
}: {
  row: LinkedRow;
  index: number;
  count: number;
  onMove: (to: number) => void;
  onToggle: (on: boolean) => void;
  onRemove: () => void;
  onDragStart: () => void;
  onDrop: () => void;
}) {
  const t = useTranslations("agents");
  const name = row.skill.name;
  return (
    <li
      draggable
      onDragStart={(e) => {
        e.dataTransfer?.setData("text/plain", name);
        onDragStart();
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        onDrop();
      }}
      style={s.row}
    >
      <span aria-hidden style={s.grip}>
        ⋮⋮
      </span>
      <Button
        kind="ghost"
        size="sm"
        icon="ArrowUp"
        aria-label={t("skills.moveUp", { name })}
        disabled={index === 0}
        onClick={() => onMove(index - 1)}
      />
      <Button
        kind="ghost"
        size="sm"
        icon="ArrowDown"
        aria-label={t("skills.moveDown", { name })}
        disabled={index === count - 1}
        onClick={() => onMove(index + 1)}
      />
      <span style={isActive(row) ? s.name : { ...s.name, ...s.muted }}>{name}</span>
      <SkillTypeBadge type={row.skill.type} />
      {!row.skill.enabled && <span style={s.note}>{t("skills.globallyDisabled")}</span>}
      <span style={s.push}>
        <label style={s.switchLabel}>
          <span style={s.visuallyHidden}>{t("skills.toggle", { name })}</span>
          <Toggle on={row.enabled} onChange={onToggle} size={16} />
        </label>
        <Button kind="ghost" size="sm" icon="X" aria-label={t("skills.unlink", { name })} onClick={onRemove} />
      </span>
    </li>
  );
}
