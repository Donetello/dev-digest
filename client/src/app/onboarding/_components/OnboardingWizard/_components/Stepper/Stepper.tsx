"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import { STEPS } from "../../constants";

/** Numbered step indicator: done = green check, current = accent, upcoming = muted. */
export function Stepper({ step }: { step: number }) {
  const t = useTranslations("onboarding");
  return (
    <ol style={{ display: "flex", alignItems: "center", margin: "0 0 30px", padding: 0, listStyle: "none" }}>
      {STEPS.map((key, i) => (
        <React.Fragment key={key}>
          <li
            aria-current={i === step ? "step" : undefined}
            style={{ display: "flex", alignItems: "center", gap: 9 }}
          >
            <span
              style={{
                width: 26,
                height: 26,
                borderRadius: 99,
                display: "grid",
                placeItems: "center",
                fontSize: 12,
                fontWeight: 700,
                background: i < step ? "var(--ok)" : i === step ? "var(--accent)" : "var(--bg-elevated)",
                color: i <= step ? "#fff" : "var(--text-muted)",
                border: i > step ? "1px solid var(--border-strong)" : "none",
              }}
            >
              {i < step ? <Icon.Check size={14} /> : i + 1}
            </span>
            <span
              style={{
                fontSize: 12.5,
                fontWeight: i === step ? 600 : 500,
                color: i <= step ? "var(--text-primary)" : "var(--text-muted)",
              }}
            >
              {t(`wizard.steps.${key}`)}
            </span>
          </li>
          {i < STEPS.length - 1 && (
            <span aria-hidden style={{ width: 40, height: 1, background: "var(--border-strong)", margin: "0 14px" }} />
          )}
        </React.Fragment>
      ))}
    </ol>
  );
}
