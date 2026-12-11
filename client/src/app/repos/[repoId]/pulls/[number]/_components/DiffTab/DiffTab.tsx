"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel, Button, Skeleton } from "@devdigest/ui";
import {
  DiffViewer,
  diffTotals,
  type DiffCommentApi,
  type DiffFindingApi,
} from "@/components/diff-viewer";
import { usePrComments, useCreatePrComment, useFindingAction } from "@/lib/hooks/reviews";
import { usePrSmartDiff } from "@/lib/hooks/smart-diff";
import { notify } from "@/lib/toast";
import type { FindingRecord, PrFile } from "@devdigest/shared";
import { FindingCard } from "../FindingCard";
import { SmartDiffGroups } from "./_components/SmartDiffGroups";
import { groupFiles, toDiffFindings } from "./helpers";
import { s } from "./styles";

interface DiffTabProps {
  prId: string | null;
  filesCount: number;
  files: PrFile[];
  /** Inline commenting is offered only on open PRs (GitHub rejects otherwise). */
  canComment?: boolean;
  /** Findings of every loaded review: their lines are marked in the diff. */
  findings?: FindingRecord[];
  /** A review ran on this PR: group headers may show finding counts. */
  reviewed?: boolean;
}

type Order = "smart" | "original";

export function DiffTab({ prId, filesCount, files, canComment, findings = [], reviewed = false }: DiffTabProps) {
  const t = useTranslations("prReview");
  const totals = diffTotals(files);
  // Dismissed findings are not marked; the rest carry the severity colour, icon and label.
  const diffFindings = React.useMemo(
    () => toDiffFindings(findings, (severity) => t(`diff.findingLabel.${severity}`)),
    [findings, t],
  );
  const findingsById = React.useMemo(() => new Map(findings.map((f) => [f.id, f])), [findings]);
  const { data: comments } = usePrComments(prId);
  const create = useCreatePrComment(prId);
  const action = useFindingAction();
  // Comments and finding cards are shown by default; the toggle hides both.
  const [showComments, setShowComments] = React.useState(true);
  const [order, setOrder] = React.useState<Order>("smart");
  const smart = usePrSmartDiff(prId);

  const commentCount = comments?.length ?? 0;
  const paths = new Set(files.map((f) => f.path));
  const cardCount = diffFindings.filter((f) => paths.has(f.path)).length;
  const toggleCount = commentCount + cardCount;

  const commenting: DiffCommentApi = {
    comments: comments ?? [],
    canComment: !!canComment && !!prId,
    showComments,
    posting: create.isPending,
    onSubmit: async (input) => {
      try {
        const res = await create.mutateAsync(input);
        setShowComments(true); // a just-posted comment shouldn't stay hidden
        return res;
      } catch (err) {
        notify.error(err instanceof Error ? err.message : t("diff.postError"));
        throw err;
      }
    },
  };

  const findingCards: DiffFindingApi = {
    showCards: showComments,
    renderCard: (id) => {
      const f = findingsById.get(id);
      return f ? (
        <FindingCard
          f={f}
          defaultExpanded
          pending={action.isPending}
          onAction={(act, reply) => action.mutate({ findingId: id, action: act, reply, prId: prId ?? undefined })}
        />
      ) : null;
    },
  };

  const groups = smart.data ? groupFiles(files, smart.data) : null;
  const smartLoading = order === "smart" && smart.isLoading;
  const smartFailed = order === "smart" && (smart.isError || (smart.data != null && groups == null));
  const showGroups = order === "smart" && groups != null;

  const viewer = (fs: PrFile[]) => (
    <DiffViewer files={fs} commenting={commenting} findings={diffFindings} findingCards={findingCards} />
  );

  return (
    <section>
      <SectionLabel
        icon="Code"
        right={
          <span style={s.actions}>
            {toggleCount > 0 && (
              <Button
                kind="ghost"
                size="sm"
                icon={showComments ? "EyeOff" : "Eye"}
                onClick={() => setShowComments((v) => !v)}
              >
                {showComments
                  ? t("diff.hideComments", { count: toggleCount })
                  : t("diff.showComments", { count: toggleCount })}
              </Button>
            )}
            <span role="group" aria-label={t("smartDiff.orderLabel")} style={s.order}>
              <Button kind="ghost" size="sm" active={order === "smart"} aria-pressed={order === "smart"} onClick={() => setOrder("smart")}>
                {t("smartDiff.smartOrder")}
              </Button>
              <Button
                kind="ghost"
                size="sm"
                active={order === "original"}
                aria-pressed={order === "original"}
                onClick={() => setOrder("original")}
              >
                {t("smartDiff.originalOrder")}
              </Button>
            </span>
          </span>
        }
      >
        {t("diff.title", { count: filesCount })} ·{" "}
        <span className="mono tnum" style={{ color: "var(--code-add-text)" }}>
          +{totals.additions}
        </span>{" "}
        <span className="mono tnum" style={{ color: "var(--code-del-text)" }}>
          −{totals.deletions}
        </span>
      </SectionLabel>
      {!reviewed && <p style={s.note}>{t("smartDiff.reviewNotRun")}</p>}
      {smartFailed && <p style={s.note}>{t("smartDiff.unavailable")}</p>}
      {smartLoading ? (
        <div style={s.loading}>
          <Skeleton height={36} />
          <Skeleton height={120} />
        </div>
      ) : showGroups ? (
        <SmartDiffGroups groups={groups} showCounts={reviewed} renderFiles={viewer} />
      ) : (
        viewer(files)
      )}
    </section>
  );
}
