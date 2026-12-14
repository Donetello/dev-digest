/* ContextTab — the "Context" tab shared by the agent editor and the skill page: the documents of the
   active repository, checked = attached to the owner. Attached ones come first in prompt order and are
   reordered by drag or ↑/↓. Every change saves the whole ordered list at once; the hook shows it
   immediately, puts the last saved set back if the save fails, and reports each failure through
   `onError` (one toast). The server owns the token total. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import { useContextDocuments, useAttachedContext, useSetAttachedContext } from "@/lib/hooks/project-context";
import { moveItem } from "@/lib/move-item";
import { useActiveRepo } from "@/lib/repo-context";
import { useToast } from "@/lib/toast";
import { ContextRow } from "../ContextRow";
import { DocumentPreview } from "../DocumentPreview";
import { TOKEN_SOFT_CAP, filterByPath, formatTokens, toRows, type ContextRow as Row } from "../helpers";
import { s } from "../styles";

const SKELETON_ROWS = 3;
// --crit alone on --crit-bg is 4.27:1 in the light theme; 70% --crit + 30% --text-primary is 6.70:1 light, 6.45:1 dark.
const OVER_CAP_TEXT = "color-mix(in srgb, var(--crit) 70%, var(--text-primary))";

interface Preview {
  path: string;
  via?: readonly string[];
}

export function ContextTab({
  owner,
  title,
  intro,
  badge,
  hint,
}: {
  owner: { kind: "agent" | "skill"; id: string };
  title: string;
  /** The line under the title; names the repository. */
  intro: (repoName: string) => string;
  badge: (attached: number, total: number) => string;
  /** A node under the total (the agent's strategy hint). */
  hint?: React.ReactNode;
}) {
  const t = useTranslations("context");
  const router = useRouter();
  const toast = useToast();
  const { activeRepo, reposLoaded } = useActiveRepo();
  const repoId = activeRepo?.id ?? null;
  const docs = useContextDocuments(repoId);
  const attached = useAttachedContext(owner, repoId);
  const save = useSetAttachedContext(owner, repoId, { onError: () => toast.error(t("tab.saveFailed")) });
  const [query, setQuery] = React.useState("");
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const dragFrom = React.useRef<string | null>(null);
  const opener = React.useRef<HTMLElement | null>(null);
  const heading = React.useRef<HTMLHeadingElement>(null);

  // After the preview closes the focus returns to the button that opened it, or to the heading.
  const wasOpen = React.useRef(false);
  React.useEffect(() => {
    if (preview === null && wasOpen.current) {
      const el = opener.current;
      (el && el.isConnected ? el : heading.current)?.focus();
    }
    wasOpen.current = preview !== null;
  }, [preview]);

  const head = (
    <h2 ref={heading} tabIndex={-1} style={s.h2}>
      {title}
    </h2>
  );

  if (!reposLoaded) {
    return (
      <div style={s.wrap}>
        <div style={s.header}>{head}</div>
        <div aria-label={t("loading")}>
          <Skeleton height={40} />
          <Skeleton height={40} style={{ marginTop: 6 }} />
        </div>
      </div>
    );
  }
  if (!activeRepo || !repoId) {
    return (
      <div style={s.wrap}>
        <div style={s.header}>{head}</div>
        <EmptyState icon="GitBranch" title={t("tab.noRepo.title")} body={t("tab.noRepo.body")} />
        <div style={{ textAlign: "center" }}>
          <Button kind="secondary" onClick={() => router.push("/onboarding")}>
            {t("tab.noRepo.cta")}
          </Button>
        </div>
      </div>
    );
  }
  if (docs.isLoading || attached.isLoading) {
    return (
      <div style={s.wrap}>
        <div style={s.header}>{head}</div>
        <div aria-label={t("loading")} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {Array.from({ length: SKELETON_ROWS }).map((_, i) => (
            <Skeleton key={i} height={40} />
          ))}
        </div>
      </div>
    );
  }
  if (docs.isError || attached.isError || !docs.data || !attached.data) {
    return (
      <div style={s.wrap}>
        <div style={s.header}>{head}</div>
        <ErrorState
          title={t("loadError")}
          onRetry={() => {
            void docs.refetch();
            void attached.refetch();
          }}
        />
      </div>
    );
  }

  const list = docs.data;
  const own = attached.data;
  const ownPaths = own.attached.map((a) => a.path);
  const rows = toRows(list.documents, own.attached);
  const visible = filterByPath(rows, query);
  const inherited = (own.inherited ?? []).filter((d) => !ownPaths.includes(d.path));
  const total = own.tokens_total;
  const over = total > TOKEN_SOFT_CAP;
  const filtering = query.trim() !== "";
  const saveSet = (paths: string[]) => save.mutate(paths);
  const setChecked = (path: string, checked: boolean) =>
    saveSet(checked ? [...ownPaths.filter((p) => p !== path), path] : ownPaths.filter((p) => p !== path));
  const open = (p: Preview) => (el: HTMLElement) => {
    opener.current = el;
    setPreview(p);
  };
  const previewVia = preview?.via;
  const previewAttached = preview ? ownPaths.includes(preview.path) : false;
  const noDocuments = list.status === "not_cloned" || list.documents.length === 0;

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        {head}
        <Badge color="var(--accent-text)" bg="var(--accent-bg)">
          {badge(ownPaths.length, list.documents.length)}
        </Badge>
        {!noDocuments && (
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("filterPlaceholder")}
            aria-label={t("filterLabel")}
            style={s.filter}
          />
        )}
      </div>
      <p style={s.intro}>{intro(activeRepo.full_name)}</p>
      <p role="status" style={s.intro}>
        {filtering ? t("matches", { count: visible.length }) : ""}
      </p>

      {noDocuments &&
        (list.status === "not_cloned" ? (
          <EmptyState icon="Folder" title={t("notCloned.title")} body={t("notCloned.body")} />
        ) : (
          <EmptyState icon="Folder" title={t("empty.title")} body={t("empty.body")} />
        ))}

      {!noDocuments && filtering && visible.length === 0 && (
        <div>
          <p style={s.message}>{t("noMatch", { query })}</p>
          <Button kind="secondary" size="sm" onClick={() => setQuery("")}>
            {t("clearFilter")}
          </Button>
        </div>
      )}

      {visible.length > 0 && (
        <ol aria-label={title} style={s.list}>
          {visible.map((row: Row) => {
            const idx = ownPaths.indexOf(row.path);
            return (
              <ContextRow
                key={row.path}
                row={row}
                index={idx}
                attachedCount={ownPaths.length}
                onCheck={(checked) => setChecked(row.path, checked)}
                onMove={(to) => saveSet(moveItem(ownPaths, idx, to))}
                onDragStart={() => (dragFrom.current = row.path)}
                onDrop={() => {
                  const from = dragFrom.current;
                  dragFrom.current = null;
                  if (from === null || from === row.path || idx < 0) return;
                  saveSet(moveItem(ownPaths, ownPaths.indexOf(from), idx));
                }}
                onPreview={open({ path: row.path })}
              />
            );
          })}
        </ol>
      )}

      {inherited.length > 0 && (
        <>
          <h3 style={s.groupLabel}>{t("tab.fromSkills")}</h3>
          <ul aria-label={t("tab.fromSkills")} style={s.list}>
            {inherited.map((d) => (
              <ContextRow
                key={d.path}
                row={{ path: d.path, attached: false, state: d.state, tokens: d.tokens }}
                index={-1}
                attachedCount={ownPaths.length}
                via={d.skills}
                onPreview={open({ path: d.path, via: d.skills })}
              />
            ))}
          </ul>
        </>
      )}

      <div style={s.footer}>
        <div>
          <div role="status" style={over ? { ...s.total, ...s.totalOver } : s.total}>
            <span>{t("tab.total", { tokens: formatTokens(total) })}</span>
            {over && (
              <Badge icon="AlertTriangle" color={OVER_CAP_TEXT} bg="var(--crit-bg)">
                {t("tab.overCap")}
              </Badge>
            )}
          </div>
          {hint && <p style={s.hint}>{hint}</p>}
        </div>
        <p style={s.injected}>{t("tab.injected")}</p>
      </div>

      {preview && (
        <DocumentPreview
          repoId={repoId}
          path={preview.path}
          attached={previewAttached}
          via={previewVia}
          onToggle={(attach) => setChecked(preview.path, attach)}
          onClose={() => setPreview(null)}
        />
      )}
    </div>
  );
}
