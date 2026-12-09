/* AgentsLayout — the frame of every /agents route (design N1/N2): app shell,
   the agent list on the left and the page (an agent's editor, or the index) on
   the right. Mounted once by app/agents/layout.tsx, so the list and its search
   are not rebuilt when the user moves between agents. With no agents at all
   the list is hidden and the index shows the full-width empty state. */
"use client";

import React from "react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { useAgent, useAgents } from "@/lib/hooks/agents";
import { AgentsSidebar } from "../AgentsSidebar";

const frame: React.CSSProperties = { display: "flex", height: "calc(100vh - 52px)" };
const main: React.CSSProperties = { flex: 1, minWidth: 0, display: "flex", flexDirection: "column" };

export function AgentsLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations("agents");
  const { id } = useParams<{ id?: string }>();
  const agents = useAgents();
  const agent = useAgent(id);
  const crumb = [
    { label: t("list.breadcrumbLab") },
    { label: t("list.breadcrumb"), href: "/agents" },
    ...(id ? [{ label: agent.data?.name ?? t("editor.agentFallback") }] : []),
  ];
  const noAgents = agents.data?.length === 0;
  return (
    <AppShell crumb={crumb}>
      <div style={frame}>
        {!noAgents && <AgentsSidebar />}
        <main style={main}>{children}</main>
      </div>
    </AppShell>
  );
}
