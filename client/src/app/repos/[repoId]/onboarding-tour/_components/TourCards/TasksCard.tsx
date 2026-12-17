/* TasksCard — up to three boxes: title, scope (a link when the file exists) and the complexity. A skeleton has no badge. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { OnboardingFirstTask, OnboardingTour } from "@devdigest/shared";
import { FileLink, type CardProps } from "./FileLink";
import { s } from "./styles";

const ENV_EXAMPLE = ".env.example";

/** A task about a missing README or a missing example environment file points at a file that is not there (A-16). */
function pointsAtMissingFile(task: OnboardingFirstTask, tour: OnboardingTour): boolean {
  if (task.line !== null) return false;
  if (task.path === "README.md") return tour.readme_path === null;
  if (task.path === ENV_EXAMPLE) return !tour.run_steps.some((step) => step.command.startsWith(`cp ${ENV_EXAMPLE} `));
  return false;
}

export function TasksCard({ tour, repoFullName }: CardProps) {
  const t = useTranslations("onboardingTour");
  if (tour.first_tasks.length === 0) return <p style={s.quiet}>{t("tasks.empty")}</p>;
  return (
    <div style={s.tasks}>
      {tour.first_tasks.map((task) => {
        const scope = task.line === null ? task.path : `${task.path}:${task.line}`;
        return (
          <article key={scope + task.title} style={s.task}>
            <h3 style={s.taskTitle}>{task.title}</h3>
            {pointsAtMissingFile(task, tour) ? (
              <span className="mono" style={{ ...s.why, overflowWrap: "anywhere" }}>
                {scope}
              </span>
            ) : (
              <FileLink repoFullName={repoFullName} commit={tour.commit} path={task.path} line={task.line} className="mono" style={s.path}>
                {scope}
              </FileLink>
            )}
            {task.complexity && (
              <span style={s.badge}>
                <span
                  aria-hidden="true"
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    background: task.complexity === "low" ? "var(--ok)" : "var(--warn)",
                  }}
                />
                {t(`tasks.${task.complexity}`)}
              </span>
            )}
          </article>
        );
      })}
    </div>
  );
}
