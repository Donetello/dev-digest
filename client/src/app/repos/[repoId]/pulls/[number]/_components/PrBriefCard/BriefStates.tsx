/* BriefStates — the states of the block that hold no brief (ui.md section 1): the placeholder while the stored
   brief loads, the load error, the empty state and the placeholder of a first generation. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Icon, Skeleton } from "@devdigest/ui";
import { s } from "./styles";

/** A placeholder in the shape of the block: summary, risks, list. */
export function BriefSkeleton() {
  return (
    <div style={s.skeleton} aria-hidden="true" data-testid="brief-skeleton">
      <Skeleton height={14} />
      <Skeleton height={14} width="80%" />
      <Skeleton height={56} />
      <Skeleton height={14} width="60%" />
      <Skeleton height={14} width="50%" />
    </div>
  );
}

export function BriefLoadError({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("brief");
  return (
    <div style={s.retryRow}>
      <p style={s.message}>{t("loadError")}</p>
      <Button kind="secondary" size="sm" onClick={onRetry}>
        {t("retry")}
      </Button>
    </div>
  );
}

/** No brief yet (also after a failed first generation: its notice stands above, in the block). */
export function BriefEmpty({ onGenerate }: { onGenerate: () => void }) {
  const t = useTranslations("brief");
  return (
    <div style={s.empty}>
      <Icon.FileText size={22} aria-hidden="true" />
      <div style={s.emptyTitle}>{t("empty.title")}</div>
      <div style={s.emptyBody}>{t("empty.body")}</div>
      <Button kind="secondary" icon="FileText" onClick={onGenerate}>
        {t("generate")}
      </Button>
    </div>
  );
}

/** The first generation runs: a placeholder with its text, no button. */
export function BriefGenerating() {
  const t = useTranslations("brief");
  return (
    <div style={s.skeleton}>
      <p style={s.message}>{t("generating")}</p>
      <BriefSkeleton />
    </div>
  );
}
