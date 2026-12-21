/* CaseRow — one case of the Evals tab: status glyph, name, last result, tag and Run / Edit / Delete. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { EvalCase } from "@devdigest/shared";
import { STATUS_GLYPH } from "../../constants";
import { caseTag } from "../../helpers";

export function CaseRow({
  c,
  running,
  runBlocked,
  onRun,
  onEdit,
  onDelete,
}: {
  c: EvalCase;
  running: boolean;
  runBlocked: boolean;
  onRun: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations("eval");
  const r = c.last_result;
  const status = r.status;
  const sub =
    status === "passed" || status === "failed"
      ? t("evalsTab.sub.expected", { expected: r.expected, got: r.got })
      : status === "error"
        ? t("evalsTab.sub.error", { error: r.error ?? "" })
        : t(`common.status.${status}`);
  const tag = caseTag(c) ?? t("evalsTab.tagEmpty");
  return (
    <li
      style={{
        display: "grid",
        gridTemplateColumns: "24px minmax(0, 1fr) auto auto",
        alignItems: "center",
        gap: 12,
        padding: "8px 12px",
        border: "1px solid var(--border)",
        borderRadius: 8,
        background: "var(--bg-elevated)",
        color: "var(--text-primary)",
      }}
    >
      <span role="img" aria-label={t(`common.status.${status}`)} style={{ fontWeight: 700, textAlign: "center" }}>
        {STATUS_GLYPH[status]}
      </span>
      <div style={{ minWidth: 0 }}>
        <div className="mono" style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" }}>
          {c.name}
        </div>
        <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>{sub}</div>
      </div>
      <span style={{ fontSize: 13, color: "var(--text-secondary)", whiteSpace: "nowrap" }}>{tag}</span>
      <div style={{ display: "flex", gap: 4 }}>
        {running ? (
          <Button kind="ghost" size="sm" icon="Play" aria-disabled="true" style={{ cursor: "not-allowed" }}>
            {t("evalsTab.rowRunning")}
          </Button>
        ) : (
          <RowButton
            icon="Play"
            label={t("evalsTab.rowRun", { name: c.name })}
            ariaDisabled={runBlocked}
            onClick={() => {
              if (!runBlocked) onRun();
            }}
          />
        )}
        <RowButton icon="Edit" label={t("evalsTab.rowEdit", { name: c.name })} onClick={onEdit} />
        <RowButton icon="Trash" label={t("evalsTab.rowDelete", { name: c.name })} onClick={onDelete} />
      </div>
    </li>
  );
}

function RowButton({
  icon,
  label,
  ariaDisabled,
  onClick,
}: {
  icon: "Play" | "Edit" | "Trash";
  label: string;
  ariaDisabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      kind="tertiary"
      size="sm"
      icon={icon}
      aria-label={label}
      title={label}
      aria-disabled={ariaDisabled}
      style={ariaDisabled ? { opacity: 0.5, cursor: "not-allowed" } : undefined}
      onClick={onClick}
    />
  );
}
