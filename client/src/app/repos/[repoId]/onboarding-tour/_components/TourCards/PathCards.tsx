/* The two cards made of files with an explanation: Critical paths (a row with "Open") and Guided reading path (numbered). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { CardProps } from "./FileLink";
import { FileLink } from "./FileLink";
import { s } from "./styles";

export function CriticalPathsCard({ tour, repoFullName }: CardProps) {
  const t = useTranslations("onboardingTour");
  if (tour.critical_paths.length === 0) return <p style={s.quiet}>{t("criticalPaths.empty")}</p>;
  return (
    <ul style={s.rows}>
      {tour.critical_paths.map((item) => (
        <li key={item.path} style={s.row}>
          <span aria-hidden="true" style={{ display: "inline-flex", paddingTop: 2, color: "var(--text-secondary)" }}>
            <Icon.File size={15} />
          </span>
          <span style={s.grow}>
            <FileLink repoFullName={repoFullName} commit={tour.commit} path={item.path} className="mono" style={s.path} />
            <span style={s.why}> {t("criticalPaths.why", { why: item.why })}</span>
          </span>
          <FileLink
            repoFullName={repoFullName}
            commit={tour.commit}
            path={item.path}
            label={t("criticalPaths.openPath", { path: item.path })}
            style={s.openLink}
          >
            {t("criticalPaths.open")}
          </FileLink>
        </li>
      ))}
    </ul>
  );
}

export function ReadingPathCard({ tour, repoFullName }: CardProps) {
  const t = useTranslations("onboardingTour");
  if (tour.reading_path.length === 0) return <p style={s.quiet}>{t("reading.empty")}</p>;
  return (
    <ol style={s.rows}>
      {tour.reading_path.map((item, i) => (
        <li key={item.path} style={s.row}>
          <span aria-hidden="true" style={s.circle}>
            {i + 1}
          </span>
          <span style={s.grow}>
            <FileLink repoFullName={repoFullName} commit={tour.commit} path={item.path} className="mono" style={s.path} />
            <span style={{ ...s.why, display: "block" }}>{item.why}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
