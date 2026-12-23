/* useExportWizard — the state of the Export to CI wizard: the step, the chosen repository, the
   settings, the hand edits of the workflow, the install action, and the preview and export calls. */
"use client";

import React from "react";
import type { Agent, CiExportInput, CiSettings } from "@devdigest/shared";
import { useRepos } from "@/lib/hooks/core";
import { useCiExport, useCiPreview } from "@/lib/hooks/ci";

export type InstallAction = CiExportInput["action"];

function downloadZip(name: string, base64: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/zip" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function useExportWizard(agent: Agent, initialRepoId: string | null) {
  const [step, setStep] = React.useState(0);
  const [pickedRepo, setPickedRepo] = React.useState(initialRepoId ?? "");
  // null: the repository's saved settings or the defaults.
  const [settings, setSettings] = React.useState<CiSettings | null>(null);
  // null: the workflow as the preview returned it.
  const [yaml, setYaml] = React.useState<string | null>(null);
  const [action, setAction] = React.useState<InstallAction>("open_pr");

  const repos = useRepos();
  const repo = repos.data?.find((r) => r.id === pickedRepo);
  const supported = agent.provider === "openrouter";
  const preview = useCiPreview(agent.id, step > 0 && supported && repo ? { repo_id: repo.id, settings } : null);
  const exporter = useCiExport(agent.id);

  const data = preview.data;
  // False while the answer on screen still belongs to the previous settings.
  const ready = !!data && !preview.isPlaceholderData;
  const workflow = data?.files.find((f) => f.editable);
  const shownSettings = settings ?? data?.settings;
  const edited = yaml !== null || !!data?.workflow_edited;
  const canContinue = step === 0 ? !!repo && supported : ready;

  return {
    step,
    repos,
    repo,
    supported,
    preview,
    exporter,
    ready,
    workflow,
    settings: shownSettings,
    yaml,
    edited,
    action,
    canContinue,
    back: () => {
      exporter.reset();
      setStep((s) => Math.max(0, s - 1));
    },
    next: () => {
      if (canContinue) setStep((s) => Math.min(3, s + 1));
    },
    pickRepo: (id: string) => {
      setPickedRepo(id);
      setSettings(null);
      setYaml(null);
    },
    changeSettings: (next: CiSettings) => setSettings(next),
    editWorkflow: (text: string) => setYaml(text === workflow?.contents ? null : text),
    // Explicit settings make the API generate the workflow instead of returning the saved one.
    resetWorkflow: () => {
      setYaml(null);
      if (shownSettings) setSettings(shownSettings);
    },
    pickAction: (next: InstallAction) => {
      exporter.reset();
      setAction(next);
    },
    install: () => {
      if (!ready || !repo || !shownSettings || exporter.isPending) return;
      exporter.mutate(
        {
          ...shownSettings,
          repo_id: repo.id,
          action,
          workflow_yaml: yaml ?? (data.workflow_edited ? (workflow?.contents ?? null) : null),
        },
        {
          onSuccess: (result) => {
            if (result.zip_name && result.zip_base64) downloadZip(result.zip_name, result.zip_base64);
          },
        },
      );
    },
  };
}

export type ExportWizardState = ReturnType<typeof useExportWizard>;
