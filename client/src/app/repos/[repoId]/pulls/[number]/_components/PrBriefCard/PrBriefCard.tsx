/* PrBriefCard — the PR Brief block of the Overview tab. Container: reads the stored brief (GET only; it never
   starts a generation by itself) and offers Generate / Regenerate. A press on a file is handed to the page. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Card, Icon } from "@devdigest/ui";
import { useBriefFollowUp, useGenerateBrief, usePrBrief } from "@/lib/hooks/brief";
import { BriefFocusList } from "./BriefFocusList";
import { BriefNotices } from "./BriefNotices";
import { BriefRisks } from "./BriefRisks";
import { BriefEmpty, BriefGenerating, BriefLoadError, BriefSkeleton } from "./BriefStates";
import { briefNotices, generatedLabel, sourceLine, type Translate } from "./brief-texts";
import type { OpenBriefFile } from "./types";
import { s } from "./styles";

interface PrBriefCardProps {
  prId: string | null | undefined;
  /** Index of the risk whose explanation is open (kept by the page, so that Back restores it). */
  openRisk: number | null;
  onToggleRisk: (next: number | null) => void;
  onOpenFile: OpenBriefFile;
}

export function PrBriefCard({ prId, openRisk, onToggleRisk, onOpenFile }: PrBriefCardProps) {
  const t = useTranslations("brief");
  const translate = t as unknown as Translate;
  const { data: state, isLoading, isError, refetch } = usePrBrief(prId);
  const generate = useGenerateBrief(prId);
  useBriefFollowUp(prId, state);

  const blockRef = React.useRef<HTMLElement>(null);
  const focusBlockOnStart = React.useRef(false);
  const wasGenerating = React.useRef<boolean | null>(null);
  const [announcement, setAnnouncement] = React.useState("");

  const generating = state?.generating ?? false;
  const start = () => {
    if (generating || generate.isPending) return;
    focusBlockOnStart.current = !state?.brief;
    generate.mutate();
  };

  // The announcements of the start and the end of a generation, and the focus after "Generate brief" is gone.
  React.useEffect(() => {
    if (!state) return;
    const before = wasGenerating.current;
    wasGenerating.current = state.generating;
    if (state.generating && before !== true) {
      setAnnouncement(t("generating"));
      if (focusBlockOnStart.current) blockRef.current?.focus();
      focusBlockOnStart.current = false;
    } else if (!state.generating && before === true) {
      setAnnouncement(state.last_failure ? t("announce.failed") : t("announce.ready"));
    }
  }, [state, t]);

  const brief = state?.brief ?? null;
  const notices = state ? briefNotices(state, translate) : [];
  const blocked = generating || generate.isPending;

  let body: React.ReactNode;
  if (isLoading) body = <BriefSkeleton />;
  else if (isError || !state) body = <BriefLoadError onRetry={() => void refetch()} />;
  else if (!brief && generating) body = <BriefGenerating />;
  else if (!brief) {
    body = (
      <>
        <BriefNotices notices={notices} />
        <BriefEmpty onGenerate={start} />
      </>
    );
  } else {
    body = (
      <>
        <BriefNotices notices={notices} />
        <p style={s.summary}>{brief.summary}</p>
        <BriefRisks risks={brief.risks} openRisk={openRisk} onToggleRisk={onToggleRisk} onOpenFile={onOpenFile} />
        <BriefFocusList items={brief.review_focus} onOpenFile={onOpenFile} />
        <p style={s.source}>{sourceLine(brief, translate)}</p>
      </>
    );
  }

  return (
    <section ref={blockRef} tabIndex={-1} aria-label={t("title")} data-testid="pr-brief">
      <Card>
        <div style={s.header}>
          <span style={s.title}>
            <Icon.FileText size={14} aria-hidden="true" />
            {t("title")}
          </span>
          {brief && (
            <span style={s.headerRight}>
              <span style={s.generated}>{generatedLabel(brief.generated_at, translate)}</span>
              <Button
                kind="secondary"
                size="sm"
                icon="RefreshCw"
                aria-disabled={blocked || undefined}
                style={blocked ? s.blocked : undefined}
                onClick={start}
              >
                {blocked ? t("regenerating") : t("regenerate")}
              </Button>
            </span>
          )}
        </div>
        {body}
        {/* The region is there from the first render, so that a screen reader announces what is put into it. */}
        <p role="status" style={s.srOnly}>
          {announcement}
        </p>
      </Card>
    </section>
  );
}
