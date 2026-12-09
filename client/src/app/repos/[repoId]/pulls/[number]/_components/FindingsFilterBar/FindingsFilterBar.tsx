/* FindingsFilterBar — the one filter bar of the Agent-runs tab (design findings.jsx):
   severity chips as a multi-select set with counts (all on by default, any combination),
   an "All categories" dropdown built from the findings' own categories, and
   "Hide low confidence". The state lives in FindingsTab and applies to every run card. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Chip, Dropdown, SEV, Toggle, CAT, type Category, type DropdownItemDef } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import { SEVERITY_LEVELS } from "../FindingsPanel/constants";
import {
  categoriesOf,
  severityCounts,
  toggleSeverity,
  type FindingsFilter,
} from "../FindingsPanel/helpers";
import { s } from "./styles";

/** Display label of a category (vendor token label; the raw value for an unknown one). */
function categoryLabel(cat: string): string {
  return CAT[cat as Category]?.label ?? cat;
}

export function FindingsFilterBar({
  findings,
  filter,
  onChange,
}: {
  /** Every finding the tab shows (all runs) — source of counts and categories. */
  findings: FindingRecord[];
  filter: FindingsFilter;
  onChange: (next: FindingsFilter) => void;
}) {
  const t = useTranslations("prReview");
  const counts = severityCounts(findings, filter);
  const categories = categoriesOf(findings);
  // The vendored Chip has no pressed state; expose it on its <button> for assistive tech.
  const sevGroup = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    sevGroup.current?.querySelectorAll("button").forEach((b, i) => {
      b.setAttribute("aria-pressed", String(filter.severities.includes(SEVERITY_LEVELS[i]!)));
    });
  }, [filter.severities]);

  const categoryItems: DropdownItemDef[] = [
    { label: t("panel.allCategories"), icon: "Tag", onClick: () => onChange({ ...filter, category: null }) },
    ...categories.map((cat) => ({
      label: categoryLabel(cat),
      icon: CAT[cat as Category]?.icon,
      onClick: () => onChange({ ...filter, category: cat }),
    })),
  ];

  return (
    <div style={s.bar}>
      <div ref={sevGroup} role="group" aria-label={t("panel.severityFilter")} style={{ display: "contents" }}>
        {SEVERITY_LEVELS.map((sev) => (
          <Chip
            key={sev}
            active={filter.severities.includes(sev)}
            onClick={() => onChange({ ...filter, severities: toggleSeverity(filter.severities, sev) })}
            icon={SEV[sev].icon}
            color={SEV[sev].c}
            count={counts[sev]}
          >
            {SEV[sev].label}
          </Chip>
        ))}
      </div>
      <div style={s.divider} />
      <div role="group" aria-label={t("panel.categoryFilter")}>
        <Dropdown
          width={200}
          items={categoryItems}
          trigger={
            <Chip icon="Tag" active={filter.category != null}>
              {filter.category == null ? t("panel.allCategories") : categoryLabel(filter.category)}
            </Chip>
          }
        />
      </div>
      {/* A <label> names the Toggle's switch button (button is a labelable element). */}
      <label style={s.toggleGroup}>
        {t("panel.hideLowConfidence")}
        <Toggle on={filter.hideLow} onChange={(hideLow) => onChange({ ...filter, hideLow })} size={16} />
      </label>
    </div>
  );
}
