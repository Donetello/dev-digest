/* SkillsIndexView — /skills: opens the first skill, or shows the empty state. */
"use client";

import React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { EmptyState, Skeleton } from "@devdigest/ui";
import { useSkills } from "@/lib/hooks/skills";
import { resolveTab } from "../../helpers";

const pad: React.CSSProperties = { padding: 28 };

export function SkillsIndexView() {
  const t = useTranslations("skills");
  const router = useRouter();
  const tab = resolveTab(useSearchParams().get("tab"));
  const { data: skills } = useSkills();
  const firstId = skills?.[0]?.id;

  React.useEffect(() => {
    if (firstId) router.replace(`/skills/${firstId}?tab=${tab}`);
  }, [firstId, router, tab]);

  if (skills && skills.length === 0) {
    return (
      <EmptyState
        icon="Sparkles"
        title={t("page.empty.title")}
        body={t("page.empty.body")}
        cta={t("page.empty.cta")}
        onCta={() => router.push("/skills/new")}
      />
    );
  }
  // Loading, a load error (the sidebar shows it), or about to open the first skill.
  return (
    <div style={pad}>
      <Skeleton height={220} />
    </div>
  );
}
