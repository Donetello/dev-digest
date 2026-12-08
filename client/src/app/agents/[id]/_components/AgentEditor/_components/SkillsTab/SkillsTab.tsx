/* SkillsTab — the agent's skills (FR-20): link, order (drag or ↑/↓), switch
   off for this agent, unlink. Every change saves the whole ordered list at once;
   the hook shows it immediately, puts it back if the save fails and reports
   every failure through `onError`. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { useAgentSkills, useSetAgentSkills } from "@/lib/hooks/agents";
import { useSkills } from "@/lib/hooks/skills";
import { useToast } from "@/lib/toast";
import { activeTokens, isActive, joinLinks, moveItem, toLinksInput, type LinkedRow } from "./helpers";
import { LinkedSkillRow } from "./_components/LinkedSkillRow";
import { AvailableSkills } from "./_components/AvailableSkills";
import { s } from "./styles";

export function SkillsTab({ agent }: { agent: Agent }) {
  const t = useTranslations("agents");
  const router = useRouter();
  const toast = useToast();
  const links = useAgentSkills(agent.id);
  const skills = useSkills();
  const setSkills = useSetAgentSkills({ onError: () => toast.error(t("skills.saveFailed")) });
  const dragFrom = React.useRef<number | null>(null);

  if (links.isLoading || skills.isLoading) {
    return (
      <div style={s.wrap}>
        <Skeleton height={36} />
        <Skeleton height={36} style={{ marginTop: 8 }} />
      </div>
    );
  }
  if (links.isError || skills.isError) {
    return (
      <ErrorState
        body={t("skills.loadError")}
        onRetry={() => {
          void links.refetch();
          void skills.refetch();
        }}
      />
    );
  }
  const allSkills = skills.data ?? [];
  if (allSkills.length === 0) {
    return (
      <EmptyState
        icon="Sparkles"
        title={t("skills.noSkills")}
        cta={t("skills.manageSkills")}
        onCta={() => router.push("/skills")}
      />
    );
  }

  const rows = joinLinks(links.data ?? [], allSkills);
  const save = (next: LinkedRow[]) => setSkills.mutate({ agentId: agent.id, links: toLinksInput(next) });
  const setRow = (i: number, enabled: boolean) => save(rows.map((r, j) => (j === i ? { ...r, enabled } : r)));

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("skills.title")}</h2>
        <span style={s.count}>
          {t("skills.enabledCount", { enabled: rows.filter(isActive).length, linked: rows.length })}
        </span>
      </div>

      {rows.length === 0 ? (
        <p style={s.empty}>{t("skills.noneLinked")}</p>
      ) : (
        <ol aria-label={t("skills.linkedTitle")} style={s.list}>
          {rows.map((row, i) => (
            <LinkedSkillRow
              key={row.skill.id}
              row={row}
              index={i}
              count={rows.length}
              onMove={(to) => save(moveItem(rows, i, to))}
              onToggle={(on) => setRow(i, on)}
              onRemove={() => save(rows.filter((_, j) => j !== i))}
              onDragStart={() => (dragFrom.current = i)}
              onDrop={() => {
                const from = dragFrom.current;
                dragFrom.current = null;
                if (from !== null && from !== i) save(moveItem(rows, from, i));
              }}
            />
          ))}
        </ol>
      )}
      <p style={s.hint}>{t("skills.orderHint")}</p>
      <p style={s.tokens}>{t("skills.activeTokens", { count: activeTokens(rows) })}</p>

      <AvailableSkills
        skills={allSkills}
        rows={rows}
        onLink={(skill) => save([...rows, { skill, enabled: true }])}
      />
    </div>
  );
}
