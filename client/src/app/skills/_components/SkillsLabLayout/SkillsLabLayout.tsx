/* SkillsLabLayout — the frame of every /skills route: app shell, the sidebar
   with the skill list, and the page (a skill, the new-skill form, or the
   empty state) on the right. Mounted once by app/skills/layout.tsx, so it is
   not rebuilt when the user moves between skills. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { SkillsLabProvider } from "../SkillsLabContext";
import { SkillsSidebar } from "../SkillsSidebar";

const frame: React.CSSProperties = { display: "flex", height: "calc(100vh - 52px)" };
const main: React.CSSProperties = { flex: 1, minWidth: 0, display: "flex", flexDirection: "column" };

export function SkillsLabLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations("skills");
  const crumb = [{ label: t("page.crumbLab") }, { label: t("page.crumbSkills"), href: "/skills" }];
  return (
    <AppShell crumb={crumb}>
      <SkillsLabProvider>
        <div style={frame}>
          <SkillsSidebar />
          <main style={main}>{children}</main>
        </div>
      </SkillsLabProvider>
    </AppShell>
  );
}
