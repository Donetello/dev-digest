/* AvailableSkills — skills not linked to this agent yet, with a filter and a
   Link button each. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, TextInput } from "@devdigest/ui";
import type { SkillListItem } from "@devdigest/shared";
import { SkillTypeBadge } from "@/components/skill-type-badge";
import { availableSkills, type LinkedRow } from "../../helpers";
import { s } from "../../styles";

export function AvailableSkills({
  skills,
  rows,
  onLink,
}: {
  skills: SkillListItem[];
  rows: LinkedRow[];
  onLink: (skill: SkillListItem) => void;
}) {
  const t = useTranslations("agents");
  const [query, setQuery] = React.useState("");
  const unlinked = availableSkills(skills, rows, "");
  const shown = availableSkills(skills, rows, query);

  return (
    <section style={s.section}>
      <h3 style={s.h3}>{t("skills.availableTitle")}</h3>
      {unlinked.length === 0 ? (
        <p style={s.empty}>{t("skills.noneAvailable")}</p>
      ) : (
        <>
          <label style={s.filter}>
            <span style={s.visuallyHidden}>{t("skills.filterPlaceholder")}</span>
            <TextInput value={query} onChange={setQuery} placeholder={t("skills.filterPlaceholder")} />
          </label>
          <ul aria-label={t("skills.availableTitle")} style={s.list}>
            {shown.map((skill) => (
              <li key={skill.id} style={s.row}>
                <span style={skill.enabled ? s.name : { ...s.name, ...s.muted }}>{skill.name}</span>
                <SkillTypeBadge type={skill.type} />
                <span style={s.push}>
                  <Button
                    size="sm"
                    icon="Plus"
                    aria-label={t("skills.linkSkill", { name: skill.name })}
                    onClick={() => onLink(skill)}
                  >
                    {t("skills.link")}
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
