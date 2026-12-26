/* CiRunsLayout — /ci-runs renders inside the app shell with the "CI Runs" breadcrumb. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";

export function CiRunsLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations("ci");
  return <AppShell crumb={[{ label: t("page.crumb") }]}>{children}</AppShell>;
}
