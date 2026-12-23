"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { AgentColumnFinding } from "@devdigest/shared";
import { useFindingAction } from "@/lib/hooks/reviews";
import { FindingCard } from "../../../../_components/FindingCard";
import { toFindingRecord } from "../../helpers";

/** One finding with its own actions, so a slow one does not lock the other cards. */
export function ColumnFindingCard({
  finding,
  prId,
  defaultExpanded,
}: {
  finding: AgentColumnFinding;
  prId: string;
  defaultExpanded: boolean;
}) {
  const t = useTranslations("multiAgent");
  const decide = useFindingAction({ goneText: t("tabs.gone") });
  const learn = useFindingAction({ goneText: t("tabs.gone") });

  return (
    <FindingCard
      f={toFindingRecord(finding)}
      defaultExpanded={defaultExpanded}
      pending={decide.isPending}
      onAction={(action) => decide.mutate({ findingId: finding.id, action, prId })}
      learn={{
        learned: finding.learned || learn.isSuccess,
        pending: learn.isPending,
        onLearn: () => learn.mutate({ findingId: finding.id, action: "learn", prId }),
      }}
    />
  );
}
