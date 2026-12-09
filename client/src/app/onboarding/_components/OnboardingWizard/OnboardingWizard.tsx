/* OnboardingWizard — first-run wizard at /onboarding: OpenAI key → GitHub PAT →
   Add repo. Centred full-screen; steps 1–2 reuse the Settings key flow, step 3
   is the Add Repository form. A configured key shows "Connected" and its step
   can simply be continued. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import { useSecretsStatus } from "@/lib/hooks";
import { AddRepoView } from "../AddRepoView";
import { KeyStep } from "./_components/KeyStep";
import { Stepper } from "./_components/Stepper";
import { STEPS } from "./constants";

export function OnboardingWizard() {
  const t = useTranslations("onboarding");
  const { data: status } = useSecretsStatus();
  const [step, setStep] = React.useState(0);
  const next = () => setStep((s) => Math.min(s + 1, STEPS.length - 1));
  const back = () => setStep((s) => Math.max(s - 1, 0));

  return (
    <div
      style={{
        width: "100%",
        minHeight: "100vh",
        background: "var(--bg-primary)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "40px 24px",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 28 }}>
        <div style={{ width: 30, height: 30, borderRadius: 8, background: "var(--text-primary)", display: "grid", placeItems: "center" }}>
          <Icon.Layers size={17} style={{ color: "var(--bg-primary)" }} />
        </div>
        <span style={{ fontSize: 18, fontWeight: 700, letterSpacing: "-0.02em" }}>{t("wizard.brand")}</span>
      </div>

      <div
        style={{
          width: 520,
          maxWidth: "100%",
          background: "var(--bg-elevated)",
          border: "1px solid var(--border)",
          borderRadius: 14,
          padding: 32,
          boxShadow: "var(--shadow-modal)",
        }}
      >
        <Stepper step={step} />
        {step === 0 && <KeyStep provider="openai" configured={status?.openai} onContinue={next} />}
        {step === 1 && <KeyStep provider="github" configured={status?.github} onBack={back} onContinue={next} />}
        {step === 2 && <AddRepoView embedded onBack={back} />}
      </div>

      <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 20 }}>
        {t("wizard.footer", { step: step + 1, total: STEPS.length })}
      </p>
    </div>
  );
}
