/* BlastRadiusCard — Overview card: what the PR's changed symbols reach (callers, endpoints, crons).
   Container: reads the stored map (GET /pulls/:id/blast, no model call); when the index is
   incomplete it says why and offers a Resync. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Card, Icon, SectionLabel, Skeleton } from "@devdigest/ui";
import { usePrBlast } from "@/lib/hooks/blast";
import { useResyncThenRefresh } from "@/lib/hooks/resync-then-refresh";
import { usePrContext } from "../../../../_components/pr-context";
import { BlastSymbolGroup } from "./_components/BlastSymbolGroup";
import { NO_RESYNC_REASONS } from "./constants";
import { callerHref } from "./helpers";
import { s } from "./styles";

interface BlastRadiusCardProps {
  prId: string | null | undefined;
  repoId: string;
}

export function BlastRadiusCard({ prId, repoId }: BlastRadiusCardProps) {
  const t = useTranslations("blast");
  const { repoFullName, headSha } = usePrContext();
  const { data, isLoading, isError, refetch } = usePrBlast(prId);
  const degraded = data?.degraded === true;
  const resync = useResyncThenRefresh(repoId, degraded, refetch);
  // Only the groups the user toggled are stored; the rest follow the default (first one open).
  const [toggled, setToggled] = React.useState<Record<string, boolean>>({});

  if (isLoading) {
    return (
      <Card style={s.card}>
        <Skeleton height={80} />
      </Card>
    );
  }

  if (isError || !data) {
    return (
      <Card style={s.card}>
        <SectionLabel icon="Zap">{t("title")}</SectionLabel>
        <p style={s.message}>{t("loadError")}</p>
      </Card>
    );
  }

  const { stats, downstream } = data;
  const canResync = degraded && !(data.reason && NO_RESYNC_REASONS.includes(data.reason));

  return (
    <Card style={s.card}>
      <SectionLabel
        icon="Zap"
        right={
          degraded ? (
            <Badge icon="AlertTriangle" color="var(--warn)" bg="var(--warn-bg)">
              {t("degraded.badge")}
            </Badge>
          ) : undefined
        }
      >
        {t("title")}
      </SectionLabel>

      {degraded && (
        <div style={s.degradedRow}>
          {data.reason && <p style={s.degradedText}>{t(`reason.${data.reason}`)}</p>}
          {canResync && (
            <Button
              size="sm"
              icon="RefreshCw"
              loading={resync.running}
              disabled={resync.running}
              onClick={resync.start}
            >
              {resync.running ? t("resyncing") : t("resync")}
            </Button>
          )}
        </div>
      )}
      {resync.timedOut && <p style={s.timeout}>{t("resyncTimeout")}</p>}

      <div style={s.stats}>
        <span style={s.stat}>
          <Icon.Code size={13} />
          {t("stat.symbols", { count: stats.symbols })}
        </span>
        <span style={s.stat}>
          <Icon.CornerDownRight size={13} />
          {t("stat.callers", { count: stats.callers })}
        </span>
        <span style={s.stat}>
          <Icon.Globe size={13} />
          {t("stat.endpoints", { count: stats.endpoints })}
        </span>
        <span style={s.stat}>
          <Icon.Clock size={13} />
          {t("stat.crons", { count: stats.crons })}
        </span>
      </div>

      {downstream.length === 0 ? (
        <p style={s.message}>
          {stats.symbols === 0 ? t("noSymbols") : t("noDownstream", { count: stats.symbols })}
        </p>
      ) : (
        <div style={s.groups}>
          {downstream.map((group, i) => (
            <BlastSymbolGroup
              key={group.symbol}
              group={group}
              expanded={toggled[group.symbol] ?? i === 0}
              onToggle={() =>
                setToggled((prev) => ({ ...prev, [group.symbol]: !(prev[group.symbol] ?? i === 0) }))
              }
              hrefFor={(file, line) => callerHref(repoFullName, data.indexed_sha, headSha, file, line)}
            />
          ))}
        </div>
      )}
    </Card>
  );
}
