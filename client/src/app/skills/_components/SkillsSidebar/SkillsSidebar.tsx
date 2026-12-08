/* SkillsSidebar — left column of the Skills Lab: heading, Add Skill, search and
   the skill cards. Lives in the route layout, so the search text and pending
   switches survive moving between skills. */
"use client";

import React from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { ErrorState, Icon, Skeleton, TextInput } from "@devdigest/ui";
import type { SkillListItem } from "@devdigest/shared";
import { useSkills } from "@/lib/hooks/skills";
import { resolveTab } from "../../helpers";
import { AddSkillButton } from "../AddSkillButton";
import { SkillCard } from "../SkillCard";
import { useSkillsLab } from "../SkillsLabContext";
import { filterSkills } from "./helpers";
import { s } from "./styles";

export function SkillsSidebar() {
  const t = useTranslations("skills");
  const router = useRouter();
  const tab = resolveTab(useSearchParams().get("tab"));
  const { id: selectedId } = useParams<{ id?: string }>();
  const { enabledOf, toggle, confirmLeave } = useSkillsLab();
  const skills = useSkills();
  const [query, setQuery] = React.useState("");

  const select = (id: string) => {
    if (id === selectedId || !confirmLeave()) return;
    router.push(`/skills/${id}?tab=${tab}`);
  };

  return (
    <aside style={s.aside}>
      <div style={s.head}>
        <div style={s.titleRow}>
          <h1 style={s.title}>{t("page.heading")}</h1>
          <AddSkillButton canLeave={confirmLeave} />
        </div>
        <label>
          <span style={s.visuallyHidden}>{t("page.searchLabel")}</span>
          <TextInput
            value={query}
            onChange={setQuery}
            placeholder={t("page.searchPlaceholder")}
            suffix={<Icon.Search size={14} />}
          />
        </label>
      </div>
      <div style={s.scroll}>
        <SkillList
          skills={skills.data}
          isLoading={skills.isLoading}
          isError={skills.isError}
          onRetry={() => skills.refetch()}
          query={query}
          render={(skill) => (
            <SkillCard
              skill={skill}
              enabled={enabledOf(skill.id, skill.enabled)}
              selected={skill.id === selectedId}
              onSelect={() => select(skill.id)}
              onToggle={(on) => toggle(skill.id, skill.name, on)}
            />
          )}
        />
      </div>
    </aside>
  );
}

function SkillList({
  skills,
  isLoading,
  isError,
  onRetry,
  query,
  render,
}: {
  skills: SkillListItem[] | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  query: string;
  render: (skill: SkillListItem) => React.ReactNode;
}) {
  const t = useTranslations("skills");
  if (isLoading) return [0, 1, 2].map((i) => <Skeleton key={i} height={110} style={s.skeleton} />);
  if (isError) return <ErrorState title={t("page.loadError")} onRetry={onRetry} />;
  if (!skills || skills.length === 0) return null; // the main area shows the empty state
  const visible = filterSkills(skills, query);
  if (visible.length === 0) return <p style={s.noMatch}>{t("page.noMatch", { query })}</p>;
  return (
    <ul aria-label={t("page.heading")} style={s.list}>
      {visible.map((skill) => (
        <li key={skill.id}>{render(skill)}</li>
      ))}
    </ul>
  );
}
