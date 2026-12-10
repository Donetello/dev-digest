/* IntentCard — Overview card with the derived PR intent. Container: reads the stored intent (never
   computes it) and offers a recompute; a failed recompute is toasted globally (MutationCache). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Card, SectionLabel, Skeleton } from "@devdigest/ui";
import { usePrIntent, useRecomputePrIntent } from "@/lib/hooks/intent";
import { IntentDetails } from "./_components/IntentDetails";
import { s } from "./styles";

export function IntentCard({ prId }: { prId: string | null | undefined }) {
  const t = useTranslations("prReview");
  const { data: record, isLoading, isError } = usePrIntent(prId);
  const recompute = useRecomputePrIntent(prId);

  if (isLoading) {
    return (
      <Card style={s.card}>
        <Skeleton height={80} />
      </Card>
    );
  }

  if (isError) {
    return (
      <Card style={s.card}>
        <SectionLabel icon="Target">{t("intent.title")}</SectionLabel>
        <p style={s.message}>{t("intent.loadError")}</p>
      </Card>
    );
  }

  if (!record) {
    return (
      <Card style={s.card}>
        <SectionLabel icon="Target">{t("intent.title")}</SectionLabel>
        <div style={s.emptyRow}>
          <p style={s.message}>{t("intent.emptyText")}</p>
          <Button size="sm" icon="Sparkles" loading={recompute.isPending} disabled={recompute.isPending} onClick={() => recompute.mutate()}>
            {recompute.isPending ? t("intent.deriving") : t("intent.deriveNow")}
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card style={s.card}>
      <IntentDetails record={record} onRecompute={() => recompute.mutate()} pending={recompute.isPending} />
    </Card>
  );
}
