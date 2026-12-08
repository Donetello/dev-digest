/* SkillView — /skills/:id: loads the skill and shows it on the ?tab= tab. */
"use client";

import React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { ErrorState, Skeleton } from "@devdigest/ui";
import { ApiError } from "@/lib/api";
import { useSkill } from "@/lib/hooks/skills";
import type { SkillTab } from "../../constants";
import { resolveTab } from "../../helpers";
import { SkillDetail } from "../SkillDetail";
import { useSkillsLab } from "../SkillsLabContext";

const loading: React.CSSProperties = { padding: 28, display: "flex", flexDirection: "column", gap: 16 };

export function SkillView({ id }: { id: string }) {
  const t = useTranslations("skills");
  const router = useRouter();
  const tab = resolveTab(useSearchParams().get("tab"));
  const { enabledOf, toggle } = useSkillsLab();
  const { data: skill, isError, error, refetch } = useSkill(id);

  if (isError) {
    const gone = error instanceof ApiError && error.status === 404;
    return <ErrorState title={t(gone ? "detail.notFound" : "detail.loadError")} onRetry={gone ? undefined : () => refetch()} />;
  }
  if (!skill) {
    return (
      <div style={loading}>
        <Skeleton height={24} width={240} />
        <Skeleton height={220} />
      </div>
    );
  }
  return (
    <SkillDetail
      skill={skill}
      tab={tab}
      onTabChange={(next: SkillTab) => router.replace(`/skills/${id}?tab=${next}`)}
      enabled={enabledOf(skill.id, skill.enabled)}
      onToggleEnabled={(on) => toggle(skill.id, skill.name, on)}
    />
  );
}
