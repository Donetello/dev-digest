/* SkillRow — one skill in the agent's list (design N2 SkillsTab): drag grip,
   checkbox, name, type. A linked row is a drag source and drop target and has
   ↑/↓ buttons as the keyboard fallback for dragging. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Icon } from "@devdigest/ui";
import { SkillTypeBadge } from "@/components/skill-type-badge";
import { isChecked, type SkillRow as Row } from "../../helpers";
import { s } from "../../styles";

export function SkillRow({
  row,
  linkedIndex,
  linkedCount,
  onCheck,
  onMove,
  onDragStart,
  onDrop,
}: {
  row: Row;
  /** Position among the linked skills (prompt order); -1 when not linked. */
  linkedIndex: number;
  linkedCount: number;
  onCheck: (checked: boolean) => void;
  onMove: (to: number) => void;
  onDragStart: () => void;
  onDrop: () => void;
}) {
  const t = useTranslations("agents");
  const name = row.skill.name;
  const checked = isChecked(row);
  // ↑/↓ at the end of the list use aria-disabled (not disabled) so a focused button keeps the focus.
  const atTop = linkedIndex === 0;
  const atBottom = linkedIndex === linkedCount - 1;
  const dragProps = row.linked
    ? {
        draggable: true,
        onDragStart: (e: React.DragEvent) => {
          e.dataTransfer?.setData("text/plain", name);
          onDragStart();
        },
        onDragOver: (e: React.DragEvent) => e.preventDefault(),
        onDrop: (e: React.DragEvent) => {
          e.preventDefault();
          onDrop();
        },
      }
    : {};
  return (
    <li {...dragProps} style={checked ? { ...s.row, ...s.rowOn } : s.row}>
      <Icon.Menu size={14} aria-hidden style={row.linked ? s.grip : { ...s.grip, ...s.gripIdle }} />
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onCheck(e.target.checked)}
        aria-label={t("skills.toggle", { name })}
        style={s.checkbox}
      />
      <span className="mono" style={row.skill.enabled ? s.name : { ...s.name, ...s.muted }}>
        {name}
      </span>
      {!row.skill.enabled && <span style={s.note}>{t("skills.globallyDisabled")}</span>}
      <span style={s.push}>
        {row.linked && (
          <>
            <Button
              kind="ghost"
              size="sm"
              icon="ArrowUp"
              aria-label={t("skills.moveUp", { name })}
              aria-disabled={atTop || undefined}
              style={atTop ? s.inert : undefined}
              onClick={() => {
                if (!atTop) onMove(linkedIndex - 1);
              }}
            />
            <Button
              kind="ghost"
              size="sm"
              icon="ArrowDown"
              aria-label={t("skills.moveDown", { name })}
              aria-disabled={atBottom || undefined}
              style={atBottom ? s.inert : undefined}
              onClick={() => {
                if (!atBottom) onMove(linkedIndex + 1);
              }}
            />
          </>
        )}
        <SkillTypeBadge type={row.skill.type} />
      </span>
    </li>
  );
}
