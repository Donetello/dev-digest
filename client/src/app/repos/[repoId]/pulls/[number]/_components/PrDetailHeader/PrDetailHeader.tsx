"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, Avatar, Badge, Button, Tabs } from "@devdigest/ui";
import { compactAge } from "@/lib/format-date";
import { RunReviewDropdown } from "../RunReviewDropdown";
import { STATUS_META } from "../../../constants";
import { TAB_RUNS } from "../../constants";
import { s } from "./styles";
import type { PrDetail } from "@/lib/types";

interface PrDetailHeaderProps {
  pr: PrDetail;
  prId: string | null;
  tab: string;
  /** Number of agent runs on this PR (the "Agent runs" tab count). */
  runsCount: number;
  /** github.com PR URL; null when the repo's full_name isn't known yet. */
  githubUrl?: string | null;
  onSetTab: (tab: string) => void;
  onRunStart: () => void;
  onRunsStarted: () => void;
  /** The sticky root element: the page measures it to offset its own sticky children. */
  ref?: React.Ref<HTMLDivElement>;
}

export function PrDetailHeader({
  pr,
  prId,
  tab,
  runsCount,
  githubUrl,
  onSetTab,
  onRunStart,
  onRunsStarted,
  ref,
}: PrDetailHeaderProps) {
  const t = useTranslations("prReview");
  const tc = useTranslations("common");
  const status = STATUS_META[pr.status] ?? STATUS_META.needs_review!;
  const statusLabel = t(`list.status.${status.labelKey}`);
  const openedAge = compactAge(pr.opened_at);

  return (
    <div ref={ref} style={s.root}>
      <div style={s.titleRow}>
        <div style={s.titleCol}>
          <h1 style={s.h1}>
            <span className="mono" style={s.prNumber}>
              #{pr.number}
            </span>
            {pr.title}
          </h1>
          <div style={s.meta}>
            <span style={s.authorChip}>
              <Avatar name={pr.author} size={17} />
              {pr.author}
            </span>
            <span style={s.branchChip}>
              <Icon.GitBranch size={13} style={{ color: "var(--text-muted)" }} />
              <span className="mono" style={s.branchMono}>
                {pr.branch}
              </span>
              <Icon.ArrowRight size={11} />
              <span className="mono" style={s.branchMono}>
                {pr.base}
              </span>
            </span>
            <span className="mono tnum">
              <span style={{ color: "var(--code-add-text)" }}>+{pr.additions}</span>{" "}
              <span style={{ color: "var(--code-del-text)" }}>−{pr.deletions}</span>
            </span>
            {openedAge && <span>{t("header.opened", { ago: tc("time.ago", { age: openedAge }) })}</span>}
            <Badge dot bg={status.bg} color={status.c}>
              {statusLabel}
            </Badge>
          </div>
        </div>
        <div style={s.actions}>
          <Button
            kind="ghost"
            size="sm"
            icon="ExternalLink"
            disabled={!githubUrl}
            onClick={() =>
              githubUrl && window.open(githubUrl, "_blank", "noopener,noreferrer")
            }
          >
            {t("header.viewOnGitHub")}
          </Button>
          {prId && (
            <RunReviewDropdown
              prId={prId}
              kind="secondary"
              warnMerged={pr.status === "merged" || pr.status === "closed"}
              onRunStart={onRunStart}
              onRunsStarted={onRunsStarted}
            />
          )}
        </div>
      </div>
      {(pr.status === "merged" || pr.status === "closed") && (
        <div style={s.staleBanner}>
          <Icon.AlertTriangle size={13} style={{ color: "var(--warn)", flexShrink: 0 }} />
          <span>{t("header.closedNotice", { status: pr.status })}</span>
        </div>
      )}
      <Tabs
        value={tab}
        onChange={onSetTab}
        pad="0"
        tabs={[
          { key: "overview", label: t("header.tabs.overview"), icon: "FileText" },
          { key: TAB_RUNS, label: t("header.tabs.findings"), icon: "Activity", count: runsCount || undefined },
          { key: "diff", label: t("header.tabs.diff"), icon: "Code", count: pr.files_count },
        ]}
      />
    </div>
  );
}
