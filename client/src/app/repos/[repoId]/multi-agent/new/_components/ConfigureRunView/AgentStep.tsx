"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Skeleton } from "@devdigest/ui";
import type { useAgentSelection } from "../../../../_components/AgentSelection";
import { AgentRows } from "./AgentRows";
import { s } from "./styles";

/** The agents to choose from, or why there are none yet. */
export function AgentStep({
  selection,
  locked,
}: {
  selection: ReturnType<typeof useAgentSelection>;
  /** While a start is sent. */
  locked: boolean;
}) {
  const t = useTranslations("multiAgent");
  const router = useRouter();
  const { agents, estimates, checked, toggle } = selection;
  const list = agents.data;

  if (agents.isLoading) {
    return (
      <>
        <span role="status" style={s.muted}>
          {t("picker.loading")}
        </span>
        <Skeleton height={56} />
        <Skeleton height={56} />
      </>
    );
  }
  if (!list) {
    return (
      <div style={s.block}>
        <span role="alert">{t("picker.loadError")}</span>
        <Button kind="secondary" size="sm" icon="RefreshCw" onClick={() => agents.refetch()}>
          {t("picker.retry")}
        </Button>
      </div>
    );
  }
  if (list.length === 0) {
    return (
      <div style={s.block}>
        <span>{t("configure.enableTitle")}</span>
        <Button kind="secondary" size="sm" icon="Cpu" onClick={() => router.push("/agents")}>
          {t("configure.goAgents")}
        </Button>
      </div>
    );
  }
  return (
    <AgentRows agents={list} estimates={estimates.data} checked={checked} locked={locked} onToggle={toggle} />
  );
}
