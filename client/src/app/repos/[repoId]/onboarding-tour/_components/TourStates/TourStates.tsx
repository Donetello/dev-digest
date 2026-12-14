/* TourStates — what the page shows instead of a tour (ui.md section 1, table "States"). The kit's EmptyState draws a
   "+" on its button, so no `cta` is passed: the button stands below it. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import { s } from "./styles";

export type TourStateKind = "loading" | "error" | "empty" | "generating" | "cloning" | "cloneFailed";

interface TourStatesProps {
  kind: TourStateKind;
  repoFullName: string;
  onRetry: () => void;
  onGenerate: () => void;
  generatePending: boolean;
  onCloneAgain: () => void;
}

export function TourStates({ kind, repoFullName, onRetry, onGenerate, generatePending, onCloneAgain }: TourStatesProps) {
  const t = useTranslations("onboardingTour");

  if (kind === "loading") {
    return (
      <div role="status" aria-label={t("states.loading")} style={s.loading}>
        <Skeleton height={26} width="45%" />
        <Skeleton height={14} width="60%" />
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} height={96} style={{ marginTop: 6 }} />
        ))}
      </div>
    );
  }
  if (kind === "error") return <ErrorState title={t("states.loadError.title")} onRetry={onRetry} />;
  if (kind === "generating") {
    return (
      <div role="status" style={s.running}>
        <span aria-hidden="true" style={{ display: "inline-flex", animation: "ddspin 1s linear infinite" }}>
          <Icon.RefreshCw size={26} />
        </span>
        <div style={s.title}>{t("states.generating.title")}</div>
        <div style={s.body}>{t("states.generating.body")}</div>
      </div>
    );
  }
  if (kind === "cloning") {
    return <EmptyState icon="GitBranch" title={t("states.cloning.title")} body={t("states.cloning.body")} />;
  }
  if (kind === "cloneFailed") {
    return (
      <>
        <EmptyState icon="GitBranch" title={t("states.cloneFailed.title")} body={t("states.cloneFailed.body", { name: repoFullName })} />
        <div style={s.action}>
          <Button kind="secondary" icon="RefreshCw" onClick={onCloneAgain}>
            {t("states.cloneFailed.cta")}
          </Button>
        </div>
      </>
    );
  }
  return (
    <>
      <EmptyState icon="Boxes" title={t("states.empty.title")} body={t("states.empty.body")} />
      <div style={s.action}>
        <Button
          kind="primary"
          icon="Sparkles"
          aria-disabled={generatePending || undefined}
          onClick={() => {
            if (!generatePending) onGenerate();
          }}
        >
          {t("states.empty.cta")}
        </Button>
      </div>
    </>
  );
}
