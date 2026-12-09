"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { EmptyState, SectionLabel } from "@devdigest/ui";
import { s } from "./styles";

interface OverviewTabProps {
  prBody: string | null | undefined;
}

/** Overview tab: the PR description, or an empty state when the PR has none. */
export function OverviewTab({ prBody }: OverviewTabProps) {
  const t = useTranslations("prReview");
  if (!prBody?.trim()) {
    return <EmptyState icon="FileText" title={t("overview.noDescription")} body={t("overview.noDescriptionHint")} />;
  }
  return (
    <section>
      <SectionLabel icon="MessageSquare">{t("overview.description")}</SectionLabel>
      <div style={s.descriptionBox}>{prBody}</div>
    </section>
  );
}
