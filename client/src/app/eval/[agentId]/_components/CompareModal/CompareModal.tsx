/* CompareModal — two done runs of an agent side by side: metric deltas (older → newer), the dataset warning and
   shared-case lines when their case sets differ, the cases that changed, the system prompt diff, and Promote of the
   newer run's configuration. All text, prompts included, is plain text. Named, Tab kept inside, Escape closes and
   the focus returns to Compare; portalled to document.body. */
"use client";

import React from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { Button, ErrorState, Modal, Skeleton } from "@devdigest/ui";
import type { EvalRun, EvalRunComparison } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { deltaPt, formatPct, formatUsd } from "@/components/eval/helpers";
import { useAgent } from "@/lib/hooks/agents";
import { useEvalCompare, usePromoteAgentVersion } from "@/lib/hooks/eval";
import { useToast } from "@/lib/toast";
import { ConfirmDialog } from "../../../_components/ConfirmDialog/ConfirmDialog";
import { useDialogA11y } from "../../../_components/useDialogA11y";
import { lineDiff } from "./line-diff";

type Ratio = "recall" | "precision" | "grounding_pass_rate";
const CARDS: readonly { key: Ratio; label: "recall" | "precision" | "citation" }[] = [
  { key: "recall", label: "recall" },
  { key: "precision", label: "precision" },
  { key: "grounding_pass_rate", label: "citation" },
];
const GLYPH = { passed: "✓", failed: "✕", error: "⚠" } as const;

export function CompareModal({
  older,
  newer,
  agentName,
  onClose,
}: {
  older: EvalRun;
  newer: EvalRun;
  agentName: string;
  onClose: () => void;
}) {
  const t = useTranslations("eval");
  const toast = useToast();
  const compare = useEvalCompare(older.id, newer.id);
  const agent = useAgent(newer.owner_id);
  const promote = usePromoteAgentVersion();
  const [confirming, setConfirming] = React.useState(false);
  const [promoteError, setPromoteError] = React.useState<string | null>(null);
  const titleId = React.useId();
  const root = React.useRef<HTMLDivElement>(null);
  useDialogA11y(root, titleId, onClose);

  const data = compare.data;
  const o = data?.older ?? older;
  const n = data?.newer ?? newer;
  const version = n.agent_version;
  const isCurrent = agent.data?.version === version;

  async function doPromote() {
    setConfirming(false);
    setPromoteError(null);
    try {
      const updated = await promote.mutateAsync({ agentId: n.owner_id, version });
      toast.success(t("compare.promoted", { agent: agentName, current: updated.version, version }));
      onClose();
    } catch (e) {
      setPromoteError(
        e instanceof ApiError && e.status === 404
          ? t("compare.notStored", { version })
          : t("compare.promoteFailed", { message: e instanceof Error ? e.message : "" }),
      );
    }
  }

  return createPortal(
    <div ref={root}>
      <Modal
        width={880}
        title={<span id={titleId}>{t("compare.title", { older: o.agent_version, newer: n.agent_version })}</span>}
        subtitle={t("compare.subtitle", { cases: n.cases_total })}
        onClose={onClose}
        footer={
          <div style={{ display: "grid", gap: 8 }}>
            {promoteError && (
              <div role="alert" style={{ fontSize: 13, color: "var(--text-primary)" }}>
                {promoteError}
              </div>
            )}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 10 }}>
              {isCurrent && (
                <span id={`${titleId}-current`} style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                  {t("compare.isCurrent", { version })}
                </span>
              )}
              <Button kind="secondary" data-autofocus onClick={onClose}>
                {t("compare.close")}
              </Button>
              <Button
                kind="primary"
                aria-disabled={isCurrent || promote.isPending || agent.isLoading}
                aria-describedby={isCurrent ? `${titleId}-current` : undefined}
                style={isCurrent || promote.isPending || agent.isLoading ? { opacity: 0.6, cursor: "not-allowed" } : undefined}
                onClick={() => {
                  if (!isCurrent && !promote.isPending && !agent.isLoading) setConfirming(true);
                }}
              >
                {promote.isPending ? t("compare.promoting") : t("compare.promote", { version })}
              </Button>
            </div>
          </div>
        }
      >
        <div style={{ padding: "16px 24px", display: "grid", gap: 18, color: "var(--text-primary)", fontSize: 14 }}>
          {compare.isLoading ? (
            <div role="status" aria-label={t("compare.loading")} style={{ display: "grid", gap: 10 }}>
              <Skeleton height={64} />
              <Skeleton height={120} />
            </div>
          ) : compare.isError || !data ? (
            <ErrorState title={t("compare.loadError")} onRetry={() => void compare.refetch()} />
          ) : (
            <CompareBody data={data} />
          )}
        </div>
      </Modal>
      {confirming && (
        <ConfirmDialog
          title={t("compare.confirm.title", { version })}
          body={t("compare.confirm.body", { version })}
          cancelLabel={t("compare.confirm.cancel")}
          confirmLabel={t("compare.confirm.confirm")}
          onCancel={() => setConfirming(false)}
          onConfirm={() => void doPromote()}
        />
      )}
    </div>,
    document.body,
  );
}

function CompareBody({ data }: { data: EvalRunComparison }) {
  const t = useTranslations("eval");
  const { older, newer, shared } = data;
  return (
    <>
      {data.dataset_differs && (
        <div role="alert" style={warning}>
          <span aria-hidden="true">⚠</span>
          {t("compare.datasetWarning", { older: older.dataset_version, newer: newer.dataset_version })}
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12 }}>
        {CARDS.map(({ key, label }) => (
          <div key={key} data-metric={key} style={card}>
            <div style={cardLabel}>{t(`common.metrics.${label}`)}</div>
            <ValuePair older={formatPct(older[key])} newer={formatPct(newer[key])} points={deltaPt(older[key], newer[key])} />
            {data.dataset_differs && (
              <div data-shared style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                {shared.cases === 0
                  ? t("compare.noShared")
                  : t("compare.shared", {
                      cases: shared.cases,
                      older: formatPct(shared.older[key]),
                      newer: formatPct(shared.newer[key]),
                    })}
              </div>
            )}
          </div>
        ))}
        <div data-metric="cost" style={card}>
          <div style={cardLabel}>{t("compare.cost")}</div>
          <ValuePair older={formatUsd(older.cost_usd)} newer={formatUsd(newer.cost_usd)} points={null} />
        </div>
      </div>
      <div style={{ color: "var(--text-secondary)", display: "flex", flexWrap: "wrap", gap: "4px 16px" }}>
        <span>{t("compare.line.model", { older: older.model, newer: newer.model })}</span>
        <span>{t("compare.line.trials", { older: older.trials, newer: newer.trials })}</span>
        <span>{t("compare.line.invalid", { older: older.invalid_citations, newer: newer.invalid_citations })}</span>
        <span>
          {t("compare.line.pass", {
            older: `${older.cases_passed}/${older.cases_total}`,
            newer: `${newer.cases_passed}/${newer.cases_total}`,
          })}
        </span>
      </div>

      {shared.cases > 0 && (
        <section style={{ display: "grid", gap: 8 }}>
          <h3 style={sectionTitle}>{t("compare.changed.heading", { count: data.changed_cases.length })}</h3>
          {data.changed_cases.length === 0 ? (
            <p style={{ margin: 0 }}>{t("compare.changed.none")}</p>
          ) : (
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 4 }}>
              {data.changed_cases.map((c) => (
                <li key={c.case_id} style={{ display: "flex", gap: 12, alignItems: "baseline" }}>
                  <span aria-hidden="true" style={{ fontWeight: 700, width: 16 }}>
                    {GLYPH[c.newer]}
                  </span>
                  <span className="mono" style={{ minWidth: 200 }}>
                    {c.name}
                  </span>
                  <span style={{ color: "var(--text-secondary)" }}>
                    {t("compare.changed.row", { older: t(`common.status.${c.older}`), newer: t(`common.status.${c.newer}`) })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <PromptDiff older={older} newer={newer} />
    </>
  );
}

function PromptDiff({ older, newer }: { older: EvalRun; newer: EvalRun }) {
  const t = useTranslations("eval");
  const before = older.system_prompt ?? "";
  const after = newer.system_prompt ?? "";
  const lines = React.useMemo(() => lineDiff(before, after), [before, after]);
  const unchanged = before === after;
  return (
    <section style={{ display: "grid", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        <h3 style={sectionTitle}>{t("compare.diff.heading")}</h3>
        {!unchanged && (
          <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>
            − {t("compare.diff.older", { version: older.agent_version })} · + {t("compare.diff.newer", { version: newer.agent_version })}
          </span>
        )}
      </div>
      {unchanged ? (
        <p style={{ margin: 0 }}>{t("compare.diff.unchanged")}</p>
      ) : (
        <pre aria-label={t("compare.diff.label")} className="mono" style={diffBox}>
          {lines.map((l, i) =>
            l.kind === "add" ? (
              <ins key={i} style={{ ...diffLine, background: "var(--ok-bg, rgba(52,211,153,0.15))", textDecoration: "none" }}>
                {"+ "}
                {l.text}
              </ins>
            ) : l.kind === "del" ? (
              <del key={i} style={{ ...diffLine, background: "var(--crit-bg, rgba(239,68,68,0.15))", textDecoration: "none" }}>
                {"- "}
                {l.text}
              </del>
            ) : (
              <span key={i} style={diffLine}>
                {"  "}
                {l.text}
              </span>
            ),
          )}
        </pre>
      )}
    </section>
  );
}

/** "78% → 82%" and the change in points with an arrow and a sign; "no change"; nothing when unknown. */
function ValuePair({ older, newer, points }: { older: string; newer: string; points: number | null }) {
  const t = useTranslations("eval");
  return (
    <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
      <span className="tnum" style={{ fontSize: 20, fontWeight: 700 }}>
        {older} → {newer}
      </span>
      {points != null &&
        (points === 0 ? (
          <span style={deltaText}>{t("compare.noChange")}</span>
        ) : (
          <span className="tnum" style={deltaText}>
            {points > 0 ? "▲" : "▼"}
            {t("compare.points", { sign: points > 0 ? "+" : "−", points: Math.abs(points) })}
          </span>
        ))}
    </div>
  );
}

const card: React.CSSProperties = {
  display: "grid",
  gap: 6,
  padding: "10px 12px",
  borderRadius: 9,
  border: "1px solid var(--border)",
  background: "var(--bg-surface)",
};
const cardLabel: React.CSSProperties = { fontSize: 12.5, fontWeight: 600, color: "var(--text-secondary)" };
const deltaText: React.CSSProperties = { fontSize: 13, fontWeight: 600, color: "var(--text-primary)" };
const warning: React.CSSProperties = {
  display: "flex",
  gap: 8,
  padding: "10px 14px",
  borderRadius: 8,
  border: "1px solid var(--warn)",
  color: "var(--text-primary)",
};
const sectionTitle: React.CSSProperties = {
  margin: 0,
  fontSize: 13,
  fontWeight: 700,
  letterSpacing: "0.04em",
  textTransform: "uppercase",
  color: "var(--text-primary)",
};
const diffBox: React.CSSProperties = {
  margin: 0,
  maxHeight: 280,
  overflow: "auto",
  padding: "8px 0",
  border: "1px solid var(--border)",
  borderRadius: 8,
  fontSize: 12.5,
  color: "var(--text-primary)",
};
const diffLine: React.CSSProperties = { display: "block", padding: "0 12px", whiteSpace: "pre-wrap" };
