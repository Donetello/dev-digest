/* RecentRunsTable — the full runs of the period, newest first. Only done runs can be selected; Compare is
   enabled by exactly two of them (AC-68) and hands them over oldest first. A running row has "Cancel run"
   with a confirmation. Failed and cancelled rows show their status and "—" instead of metrics. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { EvalRun } from "@devdigest/shared";
import { formatPct, formatRunTime, formatUsd } from "@/components/eval/helpers";
import { useCancelEvalRun } from "@/lib/hooks/eval";
import { ConfirmDialog } from "../../../_components/ConfirmDialog/ConfirmDialog";
import { RunStatusCell } from "../../../_components/RunStatusCell/RunStatusCell";
import { canCompare } from "../../helpers";

const COLUMNS = ["ranAt", "version", "dataset", "model", "trials", "recall", "precision", "citation", "invalid", "pass", "cost"] as const;

export function RecentRunsTable({
  runs,
  onCompare,
}: {
  runs: readonly EvalRun[];
  onCompare: (older: EvalRun, newer: EvalRun) => void;
}) {
  const t = useTranslations("eval");
  const cancel = useCancelEvalRun();
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [cancelling, setCancelling] = React.useState<string | null>(null);
  const hintId = React.useId();

  const rows = React.useMemo(
    () => runs.filter((r) => r.scope === "full").sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at)),
    [runs],
  );
  // A selection of a run that left the list (period change) is dropped here, while rendering.
  const selected = rows.filter((r) => selectedIds.includes(r.id) && r.status === "done");
  const enabled = canCompare(selected);

  function toggle(id: string) {
    setSelectedIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  }
  function compare() {
    if (!enabled) return;
    const [older, newer] = [...selected].sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at)) as [EvalRun, EvalRun];
    onCompare(older, newer);
  }

  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <h2 style={sectionTitle}>{t("agentDashboard.recent.heading")}</h2>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {!enabled && (
            <span id={hintId} style={{ fontSize: 13, color: "var(--text-secondary)" }}>
              {t("agentDashboard.recent.compareHint")}
            </span>
          )}
          <Button
            kind="secondary"
            aria-disabled={!enabled}
            aria-describedby={enabled ? undefined : hintId}
            style={enabled ? undefined : { opacity: 0.6, cursor: "not-allowed" }}
            onClick={compare}
          >
            {t("agentDashboard.recent.compare")}
          </Button>
        </div>
      </div>
      <div style={{ overflowX: "auto" }}>
        <table aria-label={t("agentDashboard.recent.label")} style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
          <thead>
            <tr>
              <th style={th} />
              {COLUMNS.map((c) => (
                <th key={c} scope="col" style={th}>
                  {t(`agentDashboard.recent.columns.${c}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const done = r.status === "done";
              return (
                <tr key={r.id} style={{ borderTop: "1px solid var(--border)", color: "var(--text-primary)" }}>
                  <td style={td}>
                    {done ? (
                      <input
                        type="checkbox"
                        checked={selected.some((s) => s.id === r.id)}
                        aria-label={t("agentDashboard.recent.select", { time: formatRunTime(r.started_at) })}
                        onChange={() => toggle(r.id)}
                        style={{ width: 24, height: 24, margin: 0, cursor: "pointer" }}
                      />
                    ) : (
                      <span style={{ display: "inline-block", width: 24 }} />
                    )}
                  </td>
                  <td style={td} className="tnum">
                    {formatRunTime(r.started_at)}
                  </td>
                  <td style={td}>v{r.agent_version}</td>
                  <td style={td}>v{r.dataset_version}</td>
                  <td style={td}>{r.model}</td>
                  <td style={td}>{r.trials}</td>
                  <td style={td}>{done ? formatPct(r.recall) : "—"}</td>
                  <td style={td}>{done ? formatPct(r.precision) : "—"}</td>
                  <td style={td}>{done ? formatPct(r.grounding_pass_rate) : "—"}</td>
                  <td style={td}>{done ? r.invalid_citations : "—"}</td>
                  <td style={td}>
                    <RunStatusCell run={r} />
                    {r.status === "running" && (
                      <Button kind="tertiary" size="sm" style={{ marginLeft: 8 }} onClick={() => setCancelling(r.id)}>
                        {t("agentDashboard.recent.cancelRun")}
                      </Button>
                    )}
                  </td>
                  <td style={td}>{formatUsd(r.cost_usd)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {cancelling && (
        <ConfirmDialog
          title={t("agentDashboard.recent.cancelConfirm.title")}
          body={t("agentDashboard.recent.cancelConfirm.body")}
          cancelLabel={t("agentDashboard.recent.cancelConfirm.keep")}
          confirmLabel={t("agentDashboard.recent.cancelConfirm.confirm")}
          danger
          onCancel={() => setCancelling(null)}
          onConfirm={() => {
            cancel.mutate(cancelling);
            setCancelling(null);
          }}
        />
      )}
    </div>
  );
}

const sectionTitle: React.CSSProperties = {
  margin: 0,
  fontSize: 13,
  fontWeight: 700,
  letterSpacing: "0.04em",
  textTransform: "uppercase",
  color: "var(--text-primary)",
};
const th: React.CSSProperties = { textAlign: "left", padding: "6px 10px", fontSize: 12.5, color: "var(--text-secondary)" };
const td: React.CSSProperties = { padding: "8px 10px", whiteSpace: "nowrap" };
