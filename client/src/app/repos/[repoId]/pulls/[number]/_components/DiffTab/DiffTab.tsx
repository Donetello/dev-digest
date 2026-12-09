"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel, Button, SEV } from "@devdigest/ui";
import { DiffViewer, diffTotals, type DiffCommentApi, type DiffFinding } from "@/components/diff-viewer";
import { usePrComments, useCreatePrComment } from "@/lib/hooks/reviews";
import { notify } from "@/lib/toast";
import type { FindingRecord, PrFile } from "@devdigest/shared";
import { SEVERITY_ORDER } from "../FindingsPanel/constants";

interface DiffTabProps {
  prId: string | null;
  filesCount: number;
  files: PrFile[];
  /** Inline commenting is offered only on open PRs (GitHub rejects otherwise). */
  canComment?: boolean;
  /** Findings of every loaded review: their lines are marked in the diff. */
  findings?: FindingRecord[];
}

export function DiffTab({ prId, filesCount, files, canComment, findings = [] }: DiffTabProps) {
  const t = useTranslations("prReview");
  const totals = diffTotals(files);
  // Dismissed findings are not marked; the rest carry the severity colour, icon and label.
  const diffFindings: DiffFinding[] = React.useMemo(
    () =>
      findings
        .filter((f) => !f.dismissed_at)
        .map((f) => ({
          path: f.file,
          startLine: f.start_line,
          endLine: f.end_line,
          rank: SEVERITY_ORDER[f.severity] ?? 9,
          color: SEV[f.severity].c,
          icon: SEV[f.severity].icon,
          label: t(`diff.findingLabel.${f.severity}`),
          title: f.title,
        })),
    [findings, t],
  );
  const { data: comments } = usePrComments(prId);
  const create = useCreatePrComment(prId);
  // Comments start hidden so the diff is clean by default — toggle to reveal.
  const [showComments, setShowComments] = React.useState(false);

  const commentCount = comments?.length ?? 0;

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

  return (
    <section>
      <SectionLabel
        icon="Code"
        right={
          commentCount > 0 ? (
            <Button
              kind="ghost"
              size="sm"
              icon={showComments ? "EyeOff" : "Eye"}
              onClick={() => setShowComments((v) => !v)}
            >
              {showComments
                ? t("diff.hideComments", { count: commentCount })
                : t("diff.showComments", { count: commentCount })}
            </Button>
          ) : undefined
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
      <DiffViewer files={files} commenting={commenting} findings={diffFindings} />
    </section>
  );
}
