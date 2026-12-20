/* EvalLayout — the frame of every /eval route: app shell with the breadcrumb
   "Skills Lab › Eval Dashboard [› agent]". Mounted once by app/eval/layout.tsx, so the
   loading, error and empty states of the views all render inside the shell. */
"use client";

import React from "react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { useAgents } from "@/lib/hooks/agents";

export function EvalLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations("eval");
  const { agentId } = useParams<{ agentId?: string }>();
  const agents = useAgents();
  const agentName = (agents.data ?? []).find((a) => a.id === agentId)?.name;
  const crumb = [
    { label: t("agentDashboard.skillsLab") },
    { label: t("agentDashboard.dashboard"), href: "/eval" },
    ...(agentId ? [{ label: agentName ?? t(agents.isLoading ? "agentDashboard.loading" : "agentDashboard.notFound") }] : []),
  ];
  return <AppShell crumb={crumb}>{children}</AppShell>;
}
