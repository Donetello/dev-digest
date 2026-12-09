/* /agents/:id — Agent Editor (design N2): header + tabbed editor. The agent
   list on the left comes from app/agents/layout.tsx. Tab state lives in ?tab=. */
"use client";

import React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, ErrorState, Skeleton, Icon, Badge } from "@devdigest/ui";
import { useAgent } from "@/lib/hooks/agents";
import { ApiError } from "@/lib/api";
import { resolveAgentTab } from "../../../helpers";
import { AgentEditor } from "../AgentEditor";

export function AgentEditorView({ id }: { id: string }) {
  const t = useTranslations("agents");
  const search = useSearchParams();
  const router = useRouter();
  const { data: agent, isLoading, isError, error, refetch } = useAgent(id);

  const tab = resolveAgentTab(search.get("tab"));
  const setTab = (next: string) => {
    const sp = new URLSearchParams(search.toString());
    sp.set("tab", next);
    router.replace(`/agents/${id}?${sp.toString()}`);
  };

  if (isError || (!isLoading && !agent)) {
    return (
      <ErrorState
        title={t("editor.loadErrorTitle")}
        body={error instanceof ApiError ? error.message : t("editor.loadErrorBody")}
        onRetry={() => refetch()}
      />
    );
  }

  if (isLoading || !agent) {
    return (
      <div style={{ flex: 1, padding: 28, display: "flex", flexDirection: "column", gap: 16 }}>
        <Skeleton height={24} width={240} />
        <Skeleton height={200} />
      </div>
    );
  }

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "16px 28px 0", flexShrink: 0 }}>
        <Icon.Cpu size={18} style={{ color: "var(--accent)" }} />
        <h1 style={{ fontSize: 18, fontWeight: 700 }}>{agent.name}</h1>
        <Badge color="var(--text-secondary)" mono>
          {agent.provider}/{agent.model}
        </Badge>
        {!agent.enabled && <Badge color="var(--text-muted)">{t("editor.disabled")}</Badge>}
        <div style={{ marginLeft: "auto" }}>
          <Button kind="secondary" size="sm" icon="GitPullRequest" onClick={() => router.push("/")}>
            {t("editor.runOnPr")}
          </Button>
        </div>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: "auto" }}>
        <AgentEditor agent={agent} tab={tab} onTab={setTab} />
      </div>
    </div>
  );
}
