/* DraftStatus — what the dialog shows while the draft is not ready: loading, a known failure, or a retry. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Skeleton } from "@devdigest/ui";
import type { DraftState } from "./helpers";

export function DraftStatus({
  state,
  error,
  onRetry,
}: {
  state: Exclude<DraftState, "ready">;
  error: Error | null;
  onRetry: () => void;
}) {
  const t = useTranslations("eval");
  switch (state) {
    case "loading":
      return (
        <div style={{ display: "grid", gap: 10 }}>
          <div role="status">{t("fromFinding.loading")}</div>
          <Skeleton height={20} width="60%" />
          <Skeleton height={36} />
          <Skeleton height={140} />
        </div>
      );
    case "no_diff":
      return <div role="alert">{t("fromFinding.noDiff")}</div>;
    case "agent_missing":
      return <div role="alert">{t("fromFinding.agentMissing")}</div>;
    case "not_decided":
      return <div role="alert">{t("fromFinding.notDecided")}</div>;
    case "failed":
      return (
        <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span>{t("fromFinding.loadFailed", { message: error?.message ?? "" })}</span>
          <Button kind="secondary" size="sm" onClick={onRetry}>
            {t("fromFinding.retry")}
          </Button>
        </div>
      );
  }
}
