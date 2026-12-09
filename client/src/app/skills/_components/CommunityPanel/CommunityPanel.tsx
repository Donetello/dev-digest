/* CommunityPanel — a drawer listing catalog skills (search + single-select
   filter chips). Picking "Import" hands the skill to the parent, which opens
   the review modal; nothing is saved here. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Drawer, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import type { CommunitySkill } from "@devdigest/shared";
import { useCommunitySkills } from "@/lib/hooks/skills";
import { s } from "./styles";

type ChipKey = "all" | "lang:TypeScript" | "tag:security" | "tag:performance";

const CHIPS: { key: ChipKey; label: "allLanguages" | "typescript" | "security" | "performance" }[] = [
  { key: "all", label: "allLanguages" },
  { key: "lang:TypeScript", label: "typescript" },
  { key: "tag:security", label: "security" },
  { key: "tag:performance", label: "performance" },
];

/** A chip key as the hook's filter. */
function chipFilter(key: ChipKey): { lang: string | null; tag: string | null } {
  if (key === "all") return { lang: null, tag: null };
  const [kind, value] = key.split(":") as ["lang" | "tag", string];
  return { lang: kind === "lang" ? value : null, tag: kind === "tag" ? value : null };
}

export function CommunityPanel({
  onClose,
  onImport,
}: {
  onClose: () => void;
  onImport: (skill: CommunitySkill) => void;
}) {
  const t = useTranslations("skills");
  const [q, setQ] = React.useState("");
  const [chip, setChip] = React.useState<ChipKey>("all");
  const { data, isLoading, isError, refetch } = useCommunitySkills({ q, ...chipFilter(chip) }, true);

  return (
    <Drawer width={560} title={t("community.drawerTitle")} subtitle={t("community.subtitle")} onClose={onClose}>
      <div style={s.searchRow}>
        <input
          type="text"
          aria-label={t("community.search")}
          placeholder={t("community.searchPlaceholder")}
          value={q}
          maxLength={100}
          onChange={(e) => setQ(e.target.value)}
          style={s.input}
        />
        {q && (
          <button type="button" aria-label={t("community.clear")} onClick={() => setQ("")} style={s.clear}>
            ×
          </button>
        )}
      </div>
      <div role="radiogroup" aria-label={t("community.filters")} style={s.chips}>
        {CHIPS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={chip === key}
            onClick={() => setChip(key)}
            style={{ ...s.chip, ...(chip === key ? s.chipActive : {}) }}
          >
            {key.startsWith("tag:") && <Icon.Tag size={12} />}
            {t(`community.chips.${label}`)}
          </button>
        ))}
      </div>
      {isLoading ? (
        <div aria-hidden="true" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height={84} />
          ))}
        </div>
      ) : isError ? (
        <ErrorState title={t("community.loadError")} onRetry={() => void refetch()} />
      ) : !data || data.length === 0 ? (
        <div style={s.empty}>{t("community.empty")}</div>
      ) : (
        <ul aria-label={t("community.title")} style={s.list}>
          {data.map((skill) => (
            <li key={`${skill.repo}/${skill.name}`} style={s.card}>
              <div style={s.head}>
                <span className="mono" style={s.name}>
                  {skill.name}
                </span>
                <span style={s.stars}>
                  <Icon.Star size={12} />
                  {skill.stars.toLocaleString()}
                </span>
              </div>
              <div style={s.desc}>{skill.desc}</div>
              <div style={s.meta}>
                <span className="mono">{skill.repo}</span>
                <Badge color="var(--text-muted)">{skill.lang}</Badge>
                <span style={{ marginLeft: "auto" }}>
                  <Button
                    kind="secondary"
                    size="sm"
                    icon="Plus"
                    aria-label={t("community.importLabel", { name: skill.name })}
                    onClick={() => onImport(skill)}
                  >
                    {t("community.import")}
                  </Button>
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Drawer>
  );
}
