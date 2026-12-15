"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Card, EmptyState, SectionLabel } from "@devdigest/ui";
import { s } from "./styles";

interface OverviewTabProps {
  prBody: string | null | undefined;
  /** The PR Brief block; a slot, full width above the cards. */
  brief?: React.ReactNode;
  /** The Intent card; passed in as a slot so this tab stays free of data fetching. */
  intent?: React.ReactNode;
  /** The Blast radius card; a slot too, shown on its own full-width row after the description. */
  blast?: React.ReactNode;
}

/**
 * Overview tab: a grid of cards, as in the design — the PR intent on the left, the PR description
 * (or an empty state when the PR has none) on the right. On a narrow screen the cards stack.
 */
export function OverviewTab({ prBody, brief, intent, blast }: OverviewTabProps) {
  const t = useTranslations("prReview");
  const hasBody = !!prBody?.trim();
  return (
    <div data-testid="overview-grid" style={s.grid}>
      {brief && (
        <div data-testid="overview-brief" style={s.fullRow}>
          {brief}
        </div>
      )}
      {intent}
      {hasBody ? (
        <Card style={s.card}>
          <SectionLabel icon="MessageSquare">{t("overview.description")}</SectionLabel>
          <div style={s.description}>{prBody}</div>
        </Card>
      ) : (
        <EmptyState icon="FileText" title={t("overview.noDescription")} body={t("overview.noDescriptionHint")} />
      )}
      {blast && (
        <div data-testid="overview-blast" style={s.fullRow}>
          {blast}
        </div>
      )}
    </div>
  );
}
