/* DocumentList — the left column of the Project Context page: heading, Re-index, filter,
   one row per document and the "Indexed" footer. The right side is DocumentPane. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, ErrorState, Skeleton } from "@devdigest/ui";
import type { ContextDocument } from "@devdigest/shared";
import { fileNameOf, filterByPath, folderOf, formatTokens } from "@/components/project-context/helpers";
import { s } from "./styles";

const SKELETON_ROWS = 5;

export interface DocumentListProps {
  state: "loading" | "error" | "ready" | "not_cloned";
  documents: readonly ContextDocument[];
  commit: string | null;
  tokensTotal: number;
  selected: string | null;
  onSelect: (path: string) => void;
  query: string;
  onQuery: (query: string) => void;
  /** A sync runs: Re-index shows it and ignores presses (it stays focusable). */
  running: boolean;
  /** Nothing to re-index yet (the repository is not cloned). */
  reindexBlocked: boolean;
  onReindex: () => void;
  timedOut: boolean;
  /** A sync has just ended: announced in the status region. */
  finished: boolean;
  onRetry: () => void;
}

export function DocumentList(p: DocumentListProps) {
  const t = useTranslations("context");
  const visible = filterByPath(p.documents, p.query);
  const idle = p.running || p.reindexBlocked;
  const filtering = p.query.trim() !== "";

  return (
    <aside style={s.column}>
      <div style={s.head}>
        <div style={s.headRow}>
          <h1 style={s.heading}>{t("heading")}</h1>
          <Button
            kind="secondary"
            size="sm"
            icon="RefreshCw"
            aria-disabled={idle || undefined}
            onClick={() => {
              if (!idle) p.onReindex();
            }}
            style={idle ? { opacity: 0.6, cursor: "not-allowed" } : undefined}
          >
            {p.running ? t("reindexing") : t("reindex")}
          </Button>
        </div>
        <div style={s.folders}>{t("folders")}</div>
      </div>

      {p.state === "ready" && p.documents.length > 0 && (
        <input
          type="search"
          value={p.query}
          onChange={(e) => p.onQuery(e.target.value)}
          placeholder={t("filterPlaceholder")}
          aria-label={t("filterLabel")}
          style={s.filter}
        />
      )}

      {p.timedOut && <p style={s.notice}>{t("reindexTimeout")}</p>}
      <p role="status" style={s.notice}>
        {p.finished ? t("reindexFinished") : filtering ? t("matches", { count: visible.length }) : ""}
      </p>

      {p.state === "loading" && (
        <div aria-label={t("loading")} style={s.pad}>
          {Array.from({ length: SKELETON_ROWS }).map((_, i) => (
            <Skeleton key={i} height={36} />
          ))}
        </div>
      )}
      {p.state === "error" && <ErrorState title={t("loadError")} onRetry={p.onRetry} />}

      {p.state === "ready" && p.documents.length > 0 && visible.length === 0 && (
        <>
          <p style={s.notice}>{t("noMatch", { query: p.query })}</p>
          <div style={s.clear}>
            <Button kind="secondary" size="sm" onClick={() => p.onQuery("")}>
              {t("clearFilter")}
            </Button>
          </div>
        </>
      )}

      {p.state === "ready" && visible.length > 0 && (
        <ul aria-label={t("listLabel")} style={s.list}>
          {visible.map((d) => {
            const selected = d.path === p.selected;
            const flagged = d.state !== "ok";
            return (
              <li key={d.path}>
                <button
                  type="button"
                  aria-current={selected ? "true" : undefined}
                  onClick={() => p.onSelect(d.path)}
                  style={s.row(selected)}
                >
                  <span className="mono" style={s.name(selected)}>
                    {fileNameOf(d.path)}
                  </span>
                  <span className="tnum" style={s.tokens}>
                    {flagged ? "—" : formatTokens(d.tokens)}
                  </span>
                  <span style={s.sub}>
                    <span className="mono">{folderOf(d.path)}</span>
                    <span>{flagged ? t(`label.${d.state}`) : t(`source.${d.source}`)}</span>
                    {selected && <span aria-hidden>●</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {p.state === "ready" && p.documents.length > 0 && (
        <div style={s.footer}>
          <span>{t("footer.indexed", { count: p.documents.length, tokens: formatTokens(p.tokensTotal) })}</span>
          {p.commit && <span>{t("footer.commit", { commit: p.commit.slice(0, 7) })}</span>}
        </div>
      )}
    </aside>
  );
}
