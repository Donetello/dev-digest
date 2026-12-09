/* ReviewRunAccordion — one collapsible review RUN (a single agent's pass over
   the PR), design prdetail_runs ReviewRunCard. Header: agent (Cpu square), verdict
   as coloured text, counts, score (ok/warn/crit), cost, when it ran, a "trace" link
   and delete. Body: the run's verdict block + a plain FindingCard list filtered by
   the tab's shared filter bar. A PR can have many runs (different agents / re-runs
   over time) — each is separate and collapsible so older runs don't bury the latest. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { ReviewRecord, Verdict } from "@devdigest/shared";
import { FindingsPanel } from "../FindingsPanel";
import type { FindingsFilter } from "../FindingsPanel/helpers";
import { VerdictBanner } from "../VerdictBanner";
import { useDeleteReview } from "../../../../../../../lib/hooks/reviews";
import { CostBadge } from "@/components/cost-badge";
import { formatWhen } from "@/lib/format-date";
import { VERDICT_META } from "../../constants";
import { scoreColor, verdictColor } from "../../helpers";
import { s } from "./styles";

export function ReviewRunAccordion({
  review,
  prId,
  defaultOpen = false,
  targetRunId = null,
  targetNonce = 0,
  filter,
  onOpenTrace,
}: {
  review: ReviewRecord;
  prId: string;
  defaultOpen?: boolean;
  /** When this matches review.run_id, the accordion opens and scrolls into view
   *  (driven from the Timeline: clicking an agent name navigates here). */
  targetRunId?: string | null;
  targetNonce?: number;
  /** The tab's shared findings filter (all findings when omitted). */
  filter?: FindingsFilter;
  /** Open the trace drawer for this run (the header's "trace" link). */
  onOpenTrace?: (runId: string) => void;
}) {
  const t = useTranslations("prReview");
  const [open, setOpen] = React.useState(defaultOpen);
  const rootRef = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    if (review.run_id && review.run_id === targetRunId) {
      setOpen(true);
      rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    // targetNonce is a deliberate extra dependency: re-run when the same run is targeted again.
  }, [targetRunId, targetNonce, review.run_id]);
  const del = useDeleteReview(prId);
  const findings = review.findings;
  const blockers = findings.filter((f) => f.severity === "CRITICAL" && !f.dismissed_at).length;
  const runId = review.run_id;
  const verdictKnown = review.verdict != null && review.verdict in VERDICT_META;

  return (
    <div ref={rootRef} id={runId ? `review-run-${runId}` : undefined} style={s.card}>
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault(); // Space must not also scroll the page
            setOpen((o) => !o);
          }
        }}
        style={s.header}
      >
        <span style={s.agentIcon}>
          <Icon.Cpu size={13} />
        </span>
        <span style={s.agentName}>{review.agent_name ?? t("reviewRun.agentFallback")}</span>
        {review.verdict && (
          <span style={s.verdict(verdictColor(review.verdict))}>
            {verdictKnown ? t(`reviewRun.verdict.${review.verdict}`) : review.verdict}
          </span>
        )}
        <span style={s.counts}>
          {t("reviewRun.findings", { count: findings.length })}
          {blockers > 0 ? t("reviewRun.blockers", { count: blockers }) : ""}
        </span>
        <div style={s.right}>
          {review.score != null && (
            <span className="tnum" style={s.score(scoreColor(review.score))}>
              {review.score}
            </span>
          )}
          <CostBadge usd={review.cost_usd} title={t("reviewRun.costTitle")} />
          <span style={s.when}>{formatWhen(review.created_at)}</span>
          {runId && onOpenTrace && (
            <button
              type="button"
              title={t("reviewRun.traceTitle")}
              onClick={(e) => {
                e.stopPropagation();
                onOpenTrace(runId);
              }}
              style={s.traceLink}
            >
              <Icon.PanelRight size={13} />
              {t("reviewRun.trace")}
            </button>
          )}
          <button
            onClick={(e) => {
              e.stopPropagation();
              const agent = review.agent_name ?? t("reviewRun.deleteConfirmAgentFallback");
              if (window.confirm(t("reviewRun.deleteConfirm", { agent }))) {
                del.mutate(review.id);
              }
            }}
            disabled={del.isPending}
            title={t("reviewRun.delete")}
            aria-label={t("reviewRun.delete")}
            style={s.deleteBtn(del.isPending)}
          >
            <Icon.Trash size={14} style={del.isPending ? { animation: "ddspin 1s linear infinite" } : undefined} />
          </button>
          <Icon.ChevronDown size={16} style={s.chevron(open)} />
        </div>
      </div>

      {open && (
        <div style={s.body}>
          {review.verdict && (
            <div style={s.verdictWrap}>
              <VerdictBanner
                verdict={review.verdict as Verdict}
                summary={review.summary}
                score={review.score}
                findingsCount={findings.length}
                blockers={blockers}
                agentName={review.agent_name}
              />
            </div>
          )}
          <FindingsPanel findings={findings} prId={prId} filter={filter} />
        </div>
      )}
    </div>
  );
}

export default ReviewRunAccordion;
