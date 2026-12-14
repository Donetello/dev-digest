/* RunCard — "How to run locally": one numbered row per command with a copy button, and the warning that
   the commands run code of the repository. The copy puts only the command on the clipboard. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { OnboardingRunStep } from "@devdigest/shared";
import { useCopy } from "../useCopy";
import { COMMAND_COPY_MS } from "./constants";
import { FileLink, type CardProps } from "./FileLink";
import { s } from "./styles";

function RunRow({ step, index }: { step: OnboardingRunStep; index: number }) {
  const t = useTranslations("onboardingTour");
  const { copy, state } = useCopy(COMMAND_COPY_MS);
  return (
    <li style={s.row}>
      <span aria-hidden="true" style={s.circle}>
        {index + 1}
      </span>
      <span style={s.grow}>
        <code className="mono" style={s.command}>
          {step.command}
        </code>
        {step.comment && (
          <span className="mono" style={s.why}>
            {" "}
            # {step.comment}
          </span>
        )}
      </span>
      <button
        type="button"
        aria-label={t("run.copy", { command: step.command })}
        onClick={() => void copy(step.command)}
        style={s.copyBtn}
      >
        {state === "copied" ? <Icon.Check size={14} /> : <Icon.Copy size={14} />}
      </button>
      <span role="status" style={s.copyNote}>
        {state === "copied" ? t("run.copied") : state === "failed" ? t("run.copyFailed") : ""}
      </span>
    </li>
  );
}

export function RunCard({ tour, repoFullName }: CardProps) {
  const t = useTranslations("onboardingTour");
  if (tour.run_steps.length === 0) {
    return (
      <>
        <p style={s.quiet}>{t("run.empty")}</p>
        {tour.readme_path && (
          <p style={s.quiet}>
            <FileLink repoFullName={repoFullName} commit={tour.commit} path={tour.readme_path} style={s.path}>
              {t("run.openReadme", { path: tour.readme_path })}
            </FileLink>
          </p>
        )}
      </>
    );
  }
  return (
    <>
      <ol style={s.rows}>
        {tour.run_steps.map((step, i) => (
          <RunRow key={`${i}-${step.command}`} step={step} index={i} />
        ))}
      </ol>
      <p style={s.quiet}>{t("run.warning")}</p>
    </>
  );
}
