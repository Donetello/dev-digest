/* AgentPerformanceLayout — /agent-performance renders inside the app shell with its breadcrumb. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";

export function AgentPerformanceLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations("agentPerformance");
  return <AppShell crumb={[{ label: t("title") }]}>{children}</AppShell>;
}
