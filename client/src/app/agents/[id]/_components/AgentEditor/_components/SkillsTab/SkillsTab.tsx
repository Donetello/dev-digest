/* SkillsTab — the agent's skills (FR-20, design N2): one list of every skill.
   Checked = linked to this agent and on; checking links (or switches on),
   unchecking unlinks. Linked skills come first in prompt order and are
   reordered by drag or ↑/↓. Every change saves the whole ordered list at once;
   the hook shows it immediately, puts it back if the save fails and reports
   every failure through `onError`. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, EmptyState, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { useAgentSkills, useSetAgentSkills } from "@/lib/hooks/agents";
import { useSkills } from "@/lib/hooks/skills";
import { useToast } from "@/lib/toast";
import {
  activeTokens,
  allRows,
  filterRows,
  isChecked,
  joinLinks,
  moveItem,
  setChecked,
  toLinksInput,
  type LinkedRow,
} from "./helpers";
import { SkillRow } from "./_components/SkillRow";
import { s } from "./styles";

export function SkillsTab({ agent }: { agent: Agent }) {
  const t = useTranslations("agents");
  const router = useRouter();
  const toast = useToast();
  const links = useAgentSkills(agent.id);
  const skills = useSkills();
  const setSkills = useSetAgentSkills({ onError: () => toast.error(t("skills.saveFailed")) });
  const [query, setQuery] = React.useState("");
  const dragFrom = React.useRef<string | null>(null);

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
  const all = skills.data ?? [];
  if (all.length === 0) {
    return (
      <EmptyState
        icon="Sparkles"
        title={t("skills.noSkills")}
        cta={t("skills.manageSkills")}
        onCta={() => router.push("/skills")}
      />
    );
  }

  const linked = joinLinks(links.data ?? [], all);
  const rows = allRows(linked, all);
  const visible = filterRows(rows, query);
  const linkedIndex = (id: string) => linked.findIndex((r) => r.skill.id === id);
  const save = (next: LinkedRow[]) => setSkills.mutate({ agentId: agent.id, links: toLinksInput(next) });

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("skills.title")}</h2>
        <Badge color="var(--accent-text)" bg="var(--accent-bg)">
          {t("skills.enabledCount", { enabled: rows.filter(isChecked).length, total: all.length })}
        </Badge>
        <label style={s.filter}>
          <Icon.Search size={13} aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("skills.filterPlaceholder")}
            aria-label={t("skills.filterLabel")}
            style={s.filterInput}
          />
        </label>
      </div>
      <p style={s.hint}>{t("skills.orderHint")}</p>

      {visible.length === 0 ? (
        <p style={s.empty}>{t("skills.noMatch", { query })}</p>
      ) : (
        <ol aria-label={t("skills.listLabel")} style={s.list}>
          {visible.map((row) => (
            <SkillRow
              key={row.skill.id}
              row={row}
              linkedIndex={linkedIndex(row.skill.id)}
              linkedCount={linked.length}
              onCheck={(checked) => save(setChecked(linked, row.skill, checked))}
              onMove={(to) => save(moveItem(linked, linkedIndex(row.skill.id), to))}
              onDragStart={() => (dragFrom.current = row.skill.id)}
              onDrop={() => {
                const from = dragFrom.current;
                dragFrom.current = null;
                const to = linkedIndex(row.skill.id);
                if (from === null || from === row.skill.id || to < 0) return;
                save(moveItem(linked, linkedIndex(from), to));
              }}
            />
          ))}
        </ol>
      )}
      <p style={s.tokens}>{t("skills.activeTokens", { count: activeTokens(linked) })}</p>
    </div>
  );
}
