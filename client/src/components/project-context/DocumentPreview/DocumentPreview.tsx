/* DocumentPreview — a panel over the page with one document of the repository (read-only), opened
   from a Context tab. Wraps the kit's Drawer, which has no name, no Escape and no focus handling:
   those are added here, outside it. Attach / Attached work like the checkbox of the row. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Drawer, ErrorState, Skeleton } from "@devdigest/ui";
import { ApiError } from "@/lib/api";
import { useContextDocument } from "@/lib/hooks/project-context";
import { DocumentMarkdown } from "../DocumentMarkdown";
import { formatTokens } from "../helpers";

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function DocumentPreview({
  repoId,
  path,
  attached,
  via,
  onToggle,
  onClose,
}: {
  repoId: string;
  path: string;
  /** Attached to the owner itself. */
  attached: boolean;
  /** Names of the skills it comes through when it is not attached to the owner itself. */
  via?: readonly string[];
  onToggle: (attach: boolean) => void;
  onClose: () => void;
}) {
  const t = useTranslations("context");
  const doc = useContextDocument(repoId, path);
  const root = React.useRef<HTMLDivElement>(null);
  const d = doc.data;
  const gone = doc.error instanceof ApiError && doc.error.status === 404;

  const closeRef = React.useRef(onClose);
  React.useEffect(() => {
    closeRef.current = onClose;
  });

  // Name the dialog, move focus into it, close on Escape, keep Tab inside.
  React.useEffect(() => {
    const el = root.current;
    const dialog = el?.querySelector<HTMLElement>('[role="dialog"]');
    dialog?.setAttribute("aria-label", path);
    el?.querySelector<HTMLElement>("button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab" || !dialog) return;
      const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [path]);

  const blocked = d != null && d.state !== "ok";
  const action =
    via && !attached ? (
      <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>
        {t("preview.attachedThrough", { skills: via.join(", ") })}
      </span>
    ) : (
      <Button
        kind="secondary"
        size="sm"
        icon={attached ? "Check" : undefined}
        disabled={!attached && (blocked || !d)}
        onClick={() => onToggle(!attached)}
      >
        {attached ? t("preview.attached") : t("preview.attach")}
      </Button>
    );

  return (
    <div ref={root}>
      <Drawer
        width={640}
        title={<span className="mono">{path}</span>}
        subtitle={
          d && (
            <span>
              {t(`source.${d.source}`)} · {t("usedBy", { count: d.used_by })} ·{" "}
              {t("tokensApprox", { tokens: formatTokens(d.tokens) })}
            </span>
          )
        }
        onClose={onClose}
      >
        <div style={{ marginBottom: 16 }}>{action}</div>
        {doc.isLoading ? (
          <div aria-label={t("loading")} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <Skeleton height={20} width="40%" />
            <Skeleton height={14} />
            <Skeleton height={14} width="80%" />
          </div>
        ) : gone ? (
          <p>{t("document.gone")}</p>
        ) : doc.isError || !d ? (
          <ErrorState title={t("document.loadError")} onRetry={() => void doc.refetch()} />
        ) : d.state === "too_large" ? (
          <p>{t("document.tooLarge")}</p>
        ) : d.state === "unreadable" ? (
          <p>{t("document.unreadable")}</p>
        ) : !d.content ? (
          <p>{t("document.emptyFile")}</p>
        ) : (
          <DocumentMarkdown text={d.content} />
        )}
      </Drawer>
    </div>
  );
}
