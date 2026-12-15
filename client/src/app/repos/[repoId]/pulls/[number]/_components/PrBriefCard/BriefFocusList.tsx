/* BriefFocusList — "Review focus — read these first": a numbered list, one control per row (ui.md section 2).
   Model text is rendered as plain text only (AC-32). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { BriefFocusItem } from "@devdigest/shared";
import type { OpenBriefFile } from "./types";
import { s } from "./styles";

export function BriefFocusList({ items, onOpenFile }: { items: BriefFocusItem[]; onOpenFile: OpenBriefFile }) {
  const t = useTranslations("brief");
  return (
    <section style={s.section} aria-labelledby="brief-focus-title">
      <h3 id="brief-focus-title" style={s.sectionTitle}>
        <Icon.ListChecks size={14} aria-hidden="true" />
        <span>{t("focus.title")}</span>
        <span className="tnum" style={s.count}>
          ({items.length})
        </span>
      </h3>
      <ol style={s.focusList}>
        {items.map((item, i) => {
          const label = item.line === null ? item.path : `${item.path}:${item.line}`;
          const name =
            item.line === null
              ? t("openFile", { path: item.path })
              : t("openFileLine", { path: item.path, line: item.line });
          return (
            <li key={i} style={s.focusItem}>
              <button
                type="button"
                data-brief-key={`focus-${i}`}
                aria-label={name}
                style={{ ...s.reset, ...s.focusButton }}
                onClick={() => onOpenFile({ path: item.path, line: item.line, key: `focus-${i}` })}
              >
                <span style={s.path}>{label}</span> <span style={s.reason}>{t("focus.reason", { reason: item.reason })}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
