/* ContextRow — one document in a Context tab: drag grip, checkbox, name, folder, ↑/↓, label, tokens,
   Preview. An attached row is a drag source and drop target and has ↑/↓ as the keyboard fallback.
   A row "from skills" has none of the controls except Preview. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Icon } from "@devdigest/ui";
import { fileNameOf, folderOf, formatTokens, sourceOf, type ContextRow as Row } from "../helpers";
import { s } from "../styles";

export function ContextRow({
  row,
  index,
  attachedCount,
  via,
  onCheck,
  onMove,
  onDragStart,
  onDrop,
  onPreview,
}: {
  row: Row;
  /** Position among the attached documents (prompt order); -1 when not attached. */
  index: number;
  attachedCount: number;
  /** Names of the skills this document comes through; then the row has no checkbox or arrows. */
  via?: readonly string[];
  onCheck?: (checked: boolean) => void;
  onMove?: (to: number) => void;
  onDragStart?: () => void;
  onDrop?: () => void;
  onPreview: (opener: HTMLElement) => void;
}) {
  const t = useTranslations("context");
  const { path } = row;
  const flagged = row.state !== "ok";
  const source = sourceOf(path);
  const draggable = row.attached && !via;
  const dragProps = draggable
    ? {
        draggable: true,
        onDragStart: (e: React.DragEvent) => {
          e.dataTransfer?.setData("text/plain", path);
          onDragStart?.();
        },
        onDragOver: (e: React.DragEvent) => e.preventDefault(),
        onDrop: (e: React.DragEvent) => {
          e.preventDefault();
          onDrop?.();
        },
      }
    : {};
  // A document that cannot be read can be unchecked but not attached.
  // ↑/↓ at the end of the list use aria-disabled (not disabled) so a focused button keeps the focus.
  const atTop = index === 0;
  const atBottom = index === attachedCount - 1;
  const checkDisabled = !row.attached && (row.state === "too_large" || row.state === "unreadable");
  return (
    <li {...dragProps} style={row.attached ? { ...s.row, ...s.rowOn } : s.row}>
      {!via &&
        (draggable ? <Icon.Menu size={14} aria-hidden style={s.grip} /> : <span aria-hidden style={s.gripSpacer} />)}
      {!via && (
        <label style={s.check}>
          <input
            type="checkbox"
            checked={row.attached}
            disabled={checkDisabled}
            onChange={(e) => onCheck?.(e.target.checked)}
            aria-label={t("tab.toggle", { path })}
            style={s.checkbox}
          />
        </label>
      )}
      <span style={s.names} title={path}>
        <span className="mono" style={s.name}>
          {fileNameOf(path)}
        </span>
        <span className="mono" style={s.folder}>
          {folderOf(path)}
          {via && <span style={s.via}> {t("tab.via", { skills: via.join(", ") })}</span>}
        </span>
      </span>
      <span style={s.push}>
        {draggable && (
          <>
            <Button
              kind="ghost"
              size="sm"
              icon="ArrowUp"
              aria-label={t("tab.moveUp", { path })}
              aria-disabled={atTop || undefined}
              style={atTop ? { ...s.small, ...s.inert } : s.small}
              onClick={() => {
                if (!atTop) onMove?.(index - 1);
              }}
            />
            <Button
              kind="ghost"
              size="sm"
              icon="ArrowDown"
              aria-label={t("tab.moveDown", { path })}
              aria-disabled={atBottom || undefined}
              style={atBottom ? { ...s.small, ...s.inert } : s.small}
              onClick={() => {
                if (!atBottom) onMove?.(index + 1);
              }}
            />
          </>
        )}
        {(flagged || source) && <span style={s.tag}>{flagged ? t(`label.${row.state}` as "label.missing") : t(`source.${source!}`)}</span>}
        <span className="tnum" style={s.tokens}>
          {flagged ? "—" : formatTokens(row.tokens)}
        </span>
        {row.state !== "missing" && (
          <Button
            kind="ghost"
            size="sm"
            aria-label={t("tab.previewOf", { path })}
            style={s.small}
            onClick={(e) => onPreview(e.currentTarget)}
          >
            {t("tab.preview")}
          </Button>
        )}
      </span>
    </li>
  );
}
