"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { FormField, TextInput, SelectInput, SearchableSelect, Textarea, Toggle, Button } from "@devdigest/ui";
import type { Agent, CiFailOn, Provider, ReviewStrategy } from "@devdigest/shared";
import { useDeleteAgent, useUpdateAgent, useProviderModels } from "@/lib/hooks/agents";
import { useToast } from "@/lib/toast";
import { toModelOptions } from "@/lib/model-label";
import { estimateTokens } from "@/lib/estimate-tokens";
import { PROVIDER_OPTIONS } from "../../../../../constants";
import { CI_FAIL_ON_VALUES, OUTPUT_SCHEMA_VALUE, STRATEGY_VALUES, SYSTEM_PROMPT_TOKEN_BUDGET } from "./constants";
import { draftOf, isDraftDirty, type AgentDraft } from "./helpers";
import { s } from "./styles";

/** Config tab (design N2 ConfigTab). The form is a local draft seeded from
    `agent`; Save agent stores it, Cancel resets it. The parent keys this
    component by `agent.id`, so switching agents starts a fresh draft.
    Enabled is not part of the draft: like the card switch it saves at once. */
export function ConfigTab({ agent }: { agent: Agent }) {
  const t = useTranslations("agents");
  const router = useRouter();
  const toast = useToast();
  const update = useUpdateAgent();
  const toggle = useUpdateAgent();
  const del = useDeleteAgent();
  const [draft, setDraft] = React.useState<AgentDraft>(() => draftOf(agent));
  const [enabledShown, setEnabledShown] = React.useState<boolean | null>(null);

  const set =
    <K extends keyof AgentDraft>(k: K) =>
    (v: AgentDraft[K]) =>
      setDraft((cur) => ({ ...cur, [k]: v }));
  const dirty = isDraftDirty(agent, draft);
  const enabled = enabledShown ?? agent.enabled;

  const { data: models } = useProviderModels(draft.provider);
  // Show the price (USD per 1M in/out tokens) in the label when the provider
  // exposes it (OpenRouter) so a cheap model is easy to pick; value stays the id.
  const modelOptions = toModelOptions(models);
  const hasModel = modelOptions.some((o) => (typeof o === "string" ? o : o.value) === draft.model);
  if (!hasModel) modelOptions.unshift(draft.model);
  // Empty list after load = provider key missing/invalid (listModels failed) —
  // guide the user instead of showing a silent one-item dropdown.
  const noModels = models !== undefined && models.length === 0;

  // Friendly labels for the strategy select (values come from constants).
  const strategyOptions = STRATEGY_VALUES.map((v) => ({ value: v, label: t(`config.strategyOptions.${v}`) }));
  const ciFailOnOptions = CI_FAIL_ON_VALUES.map((v) => ({ value: v, label: t(`config.ciFailOnOptions.${v}`) }));

  const promptTokens = estimateTokens(draft.system_prompt);

  const save = () =>
    update.mutate(
      { id: agent.id, patch: draft },
      {
        // Failures are surfaced by the global mutation error toast; confirm the
        // save with a success toast (not just the inline "Saved (vN)" note).
        onSuccess: (data) => toast.success(t("config.savedToast", { version: data.version })),
      },
    );

  const cancel = () => setDraft(draftOf(agent));

  const setEnabled = (on: boolean) => {
    setEnabledShown(on);
    // On failure the global toast reports it and the switch falls back to the stored value.
    toggle.mutate({ id: agent.id, patch: { enabled: on } }, { onSettled: () => setEnabledShown(null) });
  };

  const remove = () => {
    if (!window.confirm(t("config.deleteConfirm", { name: agent.name }))) return;
    del.mutate(agent.id, {
      onSuccess: () => {
        toast.success(t("config.deleted", { name: agent.name }));
        // useDeleteAgent already dropped it from the cached list, so /agents opens another agent.
        router.replace("/agents");
      },
    });
  };

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("config.title")}</h2>
        <label style={s.enabledLabel}>
          {t("config.enabled")}
          <Toggle on={enabled} onChange={setEnabled} size={16} />
        </label>
      </div>
      <FormField label={t("config.name")} required>
        <TextInput value={draft.name} onChange={set("name")} />
      </FormField>
      <FormField label={t("config.description")}>
        <TextInput value={draft.description} onChange={set("description")} />
      </FormField>
      <FormField
        label={t("config.model")}
        hint={noModels ? t("config.modelEmptyHint", { provider: draft.provider }) : t("config.modelHint")}
      >
        <SearchableSelect
          value={draft.model}
          onChange={set("model")}
          options={modelOptions}
          placeholder={t("config.modelSearch")}
        />
      </FormField>
      <FormField
        label={t("config.systemPrompt")}
        hint={t("config.systemPromptHint")}
        right={
          <span
            className="mono"
            style={promptTokens > SYSTEM_PROMPT_TOKEN_BUDGET ? { ...s.tokens, ...s.over } : s.tokens}
          >
            {t("config.promptTokens", { count: promptTokens, max: SYSTEM_PROMPT_TOKEN_BUDGET })}
          </span>
        }
      >
        <Textarea value={draft.system_prompt} onChange={set("system_prompt")} rows={8} mono />
      </FormField>
      <FormField label={t("config.outputSchema")}>
        <SelectInput
          value={OUTPUT_SCHEMA_VALUE}
          options={[{ value: OUTPUT_SCHEMA_VALUE, label: t("config.outputSchemaOption") }]}
        />
      </FormField>

      <section aria-labelledby="agent-advanced" style={s.advanced}>
        <h3 id="agent-advanced" style={s.h3}>
          {t("config.advanced")}
        </h3>
        <FormField label={t("config.provider")}>
          <SelectInput
            value={draft.provider}
            onChange={(v) => set("provider")(v as Provider)}
            options={[...PROVIDER_OPTIONS]}
          />
        </FormField>
        <FormField label={t("config.strategy")} hint={t("config.strategyHint")}>
          <SelectInput
            value={draft.strategy}
            onChange={(v) => set("strategy")(v as ReviewStrategy)}
            options={strategyOptions}
          />
        </FormField>
        <FormField label={t("config.ciFailOn")} hint={t("config.ciFailOnHint")}>
          <SelectInput
            value={draft.ci_fail_on}
            onChange={(v) => set("ci_fail_on")(v as CiFailOn)}
            options={ciFailOnOptions}
          />
        </FormField>
        <FormField label={t("config.repoIntel")} hint={t("config.repoIntelHint")}>
          <label style={s.inlineToggle}>
            <span style={s.visuallyHidden}>{t("config.repoIntel")}</span>
            <Toggle on={draft.repo_intel} onChange={set("repo_intel")} size={16} />
          </label>
        </FormField>
      </section>

      <div style={s.actions}>
        <Button kind="primary" icon="Check" onClick={save} disabled={update.isPending}>
          {update.isPending ? t("config.saving") : t("config.save")}
        </Button>
        <Button kind="ghost" onClick={cancel} disabled={!dirty || update.isPending}>
          {t("config.cancel")}
        </Button>
        {update.isSuccess && !dirty && (
          <span style={s.savedNote}>{t("config.saved", { version: update.data?.version })}</span>
        )}
      </div>

      <div style={s.danger}>
        <div style={s.dangerText}>
          <div style={s.dangerTitle}>{t("config.deleteTitle")}</div>
          <div style={s.dangerBody}>{t("config.deleteBody")}</div>
        </div>
        <Button kind="danger" size="sm" icon="Trash" onClick={remove} disabled={del.isPending}>
          {t("config.delete")}
        </Button>
      </div>
    </div>
  );
}
