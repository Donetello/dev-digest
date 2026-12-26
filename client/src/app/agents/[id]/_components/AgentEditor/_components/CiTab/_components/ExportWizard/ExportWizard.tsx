/* ExportWizard — Export to CI in four steps (Target, Preview, Configure, Install), in a modal. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, ErrorState, ExportWizardSteps, Modal, Skeleton } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { useDialogA11y } from "@/components/eval/useDialogA11y";
import { ConfigureStep } from "./ConfigureStep";
import { InstallStep } from "./InstallStep";
import { PreviewStep } from "./PreviewStep";
import { TargetStep } from "./TargetStep";
import { useExportWizard } from "./useExportWizard";

export function ExportWizard({
  agent,
  initialRepoId,
  onClose,
}: {
  agent: Agent;
  initialRepoId: string | null;
  onClose: () => void;
}) {
  const t = useTranslations("ci");
  const wizard = useExportWizard(agent, initialRepoId);
  const { step, preview, exporter } = wizard;
  const titleId = React.useId();
  const root = React.useRef<HTMLDivElement>(null);
  useDialogA11y(root, titleId, onClose);
  // "Back" and "Reset my edits" remove themselves: put the focus they held on the main button.
  React.useEffect(() => {
    const dialog = root.current?.querySelector<HTMLElement>('[role="dialog"]');
    if (dialog && !dialog.contains(document.activeElement)) dialog.querySelector<HTMLElement>("[data-primary]")?.focus();
  }, [step, wizard.edited]);

  const labels = (["target", "preview", "configure", "install"] as const).map((k) => t(`exportWizard.steps.${k}`));
  const last = step === labels.length - 1;
  const blocked = last ? !wizard.ready || exporter.isPending : !wizard.canContinue;

  let body: React.ReactNode;
  if (step === 0) {
    body = <TargetStep wizard={wizard} />;
  } else if (preview.data) {
    const Step = step === 1 ? PreviewStep : step === 2 ? ConfigureStep : InstallStep;
    body = <Step wizard={wizard} preview={preview.data} />;
  } else if (preview.isError) {
    body = <ErrorState title={t("exportWizard.previewError")} body={preview.error.message} onRetry={() => void preview.refetch()} />;
  } else {
    body = (
      <div role="status" aria-label={t("exportWizard.generating")}>
        <Skeleton height={200} />
      </div>
    );
  }

  return (
    <div ref={root}>
      <Modal
        width={720}
        title={<span id={titleId}>{t("exportWizard.title")}</span>}
        subtitle={t("exportWizard.subtitle", { agentName: agent.name })}
        onClose={onClose}
        footer={
          exporter.data ? (
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <Button kind="primary" autoFocus onClick={onClose}>{t("exportWizard.close")}</Button>
            </div>
          ) : (
            <div style={{ display: "grid", gap: 12 }}>
              {exporter.error && (
                <div role="alert" style={{ fontSize: 13, color: "var(--text-primary)", background: "var(--crit-bg)", borderRadius: 7, padding: "9px 12px" }}>
                  {exporter.error.message}
                </div>
              )}
              <div style={{ display: "flex", alignItems: "center" }}>
                {step > 0 && (
                  <Button kind="ghost" icon="ChevronLeft" onClick={wizard.back}>{t("exportWizard.back")}</Button>
                )}
                {/* aria-disabled, not disabled: a disabled button would lose the keyboard focus. */}
                <Button
                  kind="primary"
                  data-primary
                  iconRight={last ? undefined : "ArrowRight"}
                  aria-disabled={blocked}
                  style={{ marginLeft: "auto", ...(blocked ? { opacity: 0.6, cursor: "not-allowed" } : {}) }}
                  onClick={() => {
                    if (blocked) return;
                    if (last) wizard.install();
                    else wizard.next();
                  }}
                >
                  {!last ? t("exportWizard.continue") : exporter.isPending ? t("exportWizard.installing") : t("exportWizard.install")}
                </Button>
              </div>
            </div>
          )
        }
      >
        <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--border)" }}>
          <ExportWizardSteps step={step} labels={labels} />
        </div>
        <div style={{ padding: 20 }}>{body}</div>
      </Modal>
    </div>
  );
}
