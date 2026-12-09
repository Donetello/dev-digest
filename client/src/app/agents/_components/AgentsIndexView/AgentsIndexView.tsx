/* AgentsIndexView — /agents: opens the first agent (keeping ?tab=), or shows
   the empty state (design AgentsEmpty) with "Create your first agent" and a
   "Start from template ▾" menu. */
"use client";

import React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Dropdown, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import { useAgents } from "@/lib/hooks/agents";
import { resolveAgentTab } from "../../helpers";
import { templateItems } from "../AddAgentMenu";
import { useCreateAgentModal } from "../CreateAgentModal";
import { s } from "./styles";

export function AgentsIndexView() {
  const t = useTranslations("agents");
  const router = useRouter();
  const tab = resolveAgentTab(useSearchParams().get("tab"));
  const { data: agents, isError, refetch } = useAgents();
  const { open, modal } = useCreateAgentModal();
  const firstId = agents?.[0]?.id;

  React.useEffect(() => {
    if (firstId) router.replace(`/agents/${firstId}?tab=${tab}`);
  }, [firstId, router, tab]);

  if (isError) return <ErrorState body={t("list.loadError")} onRetry={() => refetch()} />;
  if (agents && agents.length === 0) {
    return (
      <div style={s.wrap}>
        {modal}
        <div style={s.box}>
          <div style={s.icon}>
            <Icon.Cpu size={30} />
          </div>
          <h2 style={s.title}>{t("list.emptyTitle")}</h2>
          <p style={s.body}>{t("list.emptyBody")}</p>
          <div style={s.actions}>
            <Button kind="primary" icon="Plus" onClick={() => open()}>
              {t("list.emptyCta")}
            </Button>
            <Dropdown
              width={220}
              trigger={
                <Button kind="secondary" iconRight="ChevronDown">
                  {t("list.startFromTemplate")}
                </Button>
              }
              items={templateItems(open)}
            />
          </div>
        </div>
      </div>
    );
  }
  // Loading, or about to open the first agent.
  return (
    <div style={s.pad}>
      <Skeleton height={220} />
    </div>
  );
}
