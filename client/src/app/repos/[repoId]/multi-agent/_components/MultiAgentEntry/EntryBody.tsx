"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ErrorState, Skeleton } from "@devdigest/ui";

/** What is shown until the page goes on: the search for the newest run, or its failure. */
export function EntryBody({ repoId, failed, onRetry }: { repoId: string; failed: boolean; onRetry: () => void }) {
  const t = useTranslations("multiAgent");
  if (failed) {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
        <ErrorState title={t("entry.loadError")} onRetry={onRetry} />
        <Link href={`/repos/${repoId}/multi-agent/new`} style={{ textDecoration: "underline", fontSize: 13.5 }}>
          {t("entry.startNew")}
        </Link>
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, padding: "24px 28px" }}>
      <span role="status" style={{ fontSize: 13, color: "var(--text-secondary)" }}>
        {t("entry.loading")}
      </span>
      <Skeleton height={28} width={360} />
      <Skeleton height={200} />
    </div>
  );
}
