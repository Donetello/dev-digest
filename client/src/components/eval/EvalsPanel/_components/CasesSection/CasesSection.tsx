/* CasesSection — the owner's cases of the Evals tab: passing count, Run all / New case, the notes about
   a missing agent or a failed start (text in place, never a toast) and one row per case. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { EvalCase } from "@devdigest/shared";
import { passingCount } from "../../helpers";
import { sectionTitle } from "../../styles";
import { CaseRow } from "../CaseRow/CaseRow";

export function CasesSection({
  cases,
  blockedRuns,
  skillWithoutAgent,
  startErrorText,
  showAddKey,
  singleCaseId,
  onRunAll,
  onNewCase,
  onRunCase,
  onEditCase,
  onDeleteCase,
}: {
  cases: readonly EvalCase[];
  blockedRuns: boolean;
  skillWithoutAgent: boolean;
  startErrorText: string | null;
  showAddKey: boolean;
  /** The case whose single run is in flight. */
  singleCaseId: string | null;
  onRunAll: () => void;
  onNewCase: () => void;
  onRunCase: (id: string) => void;
  onEditCase: (id: string) => void;
  onDeleteCase: (c: EvalCase) => void;
}) {
  const t = useTranslations("eval");
  return (
    <section style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <h3 style={sectionTitle}>{t("evalsTab.casesHeading")}</h3>
        <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>
          {t("evalsTab.passing", { passed: passingCount(cases), total: cases.length })}
        </span>
        <div style={{ flex: 1 }} />
        <Button
          kind="secondary"
          icon="Play"
          aria-disabled={blockedRuns}
          style={blockedRuns ? { opacity: 0.6, cursor: "not-allowed" } : undefined}
          onClick={() => {
            if (!blockedRuns) onRunAll();
          }}
        >
          {t("evalsTab.runAll")}
        </Button>
        <Button kind="primary" icon="Plus" onClick={onNewCase}>
          {t("evalsTab.newCase")}
        </Button>
      </div>
      {skillWithoutAgent && <div style={{ fontSize: 13, color: "var(--text-primary)" }}>{t("evalsTab.needAgent")}</div>}
      {startErrorText && (
        <div role="alert" style={{ fontSize: 13, color: "var(--text-primary)" }}>
          {startErrorText}
          {showAddKey && (
            <>
              {" "}
              <Link href="/settings/api-keys" style={{ color: "var(--accent-text)", textDecoration: "underline" }}>
                {t("runDialog.addKey")}
              </Link>
            </>
          )}
        </div>
      )}
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 6 }}>
        {cases.map((c) => (
          <CaseRow
            key={c.id}
            c={c}
            running={singleCaseId === c.id}
            runBlocked={blockedRuns}
            onRun={() => onRunCase(c.id)}
            onEdit={() => onEditCase(c.id)}
            onDelete={() => onDeleteCase(c)}
          />
        ))}
      </ul>
    </section>
  );
}
