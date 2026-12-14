/* DocumentPane — the right side of the Project Context page: header and formatted text of the
   selected document, or the state that explains why there is no text. Read-only. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { ErrorState, Skeleton } from "@devdigest/ui";
import { DocumentMarkdown } from "@/components/project-context/DocumentMarkdown";
import { formatTokens } from "@/components/project-context/helpers";
import { ApiError } from "@/lib/api";
import { useContextDocument } from "@/lib/hooks/project-context";
import { s } from "./styles";

export function DocumentPane({ repoId, path, inList }: { repoId: string; path: string; inList: boolean }) {
  const t = useTranslations("context");
  // A path that is not in the server's list is never requested.
  const doc = useContextDocument(repoId, inList ? path : null);
  const gone = !inList || (doc.error instanceof ApiError && doc.error.status === 404);
  const d = doc.data;

  return (
    <section aria-label={path} style={s.pane}>
      <header style={s.header}>
        <h2 className="mono" style={s.path}>
          {path}
        </h2>
        {d && !gone && (
          <>
            <span style={s.meta}>{t(`source.${d.source}`)}</span>
            <span style={s.meta}>{t("usedBy", { count: d.used_by })}</span>
            <span className="tnum" style={s.meta}>
              {t("tokensApprox", { tokens: formatTokens(d.tokens) })}
            </span>
          </>
        )}
      </header>
      <div style={s.body}>
        {gone ? (
          <p style={s.message}>{t("document.gone")}</p>
        ) : doc.isLoading ? (
          <div aria-label={t("loading")} style={s.skeletons}>
            <Skeleton height={22} width="40%" />
            <Skeleton height={14} />
            <Skeleton height={14} />
            <Skeleton height={14} width="80%" />
          </div>
        ) : doc.isError || !d ? (
          <ErrorState title={t("document.loadError")} onRetry={() => void doc.refetch()} />
        ) : d.state === "too_large" ? (
          <p style={s.message}>{t("document.tooLarge")}</p>
        ) : d.state === "unreadable" ? (
          <p style={s.message}>{t("document.unreadable")}</p>
        ) : !d.content ? (
          <p style={s.message}>{t("document.emptyFile")}</p>
        ) : (
          <DocumentMarkdown text={d.content} />
        )}
      </div>
    </section>
  );
}
