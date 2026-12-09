/* KeyStep — one API-key step of the first-run wizard (OpenAI key / GitHub PAT).
   Reuses the Settings save/test flow: the server stores a typed key only once
   it passes the connection test. The typed key is never pre-filled or logged,
   and is dropped from the input as soon as it is verified. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Icon, TextInput } from "@devdigest/ui";
import { useTestConnection } from "@/lib/hooks";
import { ApiError } from "@/lib/api";
import type { ConnTestProvider } from "@/lib/types";
import { KEY_LINKS } from "../../constants";

interface Props {
  provider: Extract<ConnTestProvider, "openai" | "github">;
  /** From GET /settings/secrets-status; undefined while loading. */
  configured: boolean | undefined;
  onBack?: () => void;
  onContinue: () => void;
}

export function KeyStep({ provider, configured, onBack, onContinue }: Props) {
  const t = useTranslations("onboarding");
  const [val, setVal] = React.useState("");
  const [reveal, setReveal] = React.useState(false);
  const [res, setRes] = React.useState<{ ok: boolean; message: string } | null>(null);
  const test = useTestConnection();

  const candidate = val.trim() || undefined;

  /** Test (and, on success, store) the typed key; with nothing typed, tests the stored one. */
  const run = async (): Promise<boolean> => {
    setRes(null);
    try {
      const r = await test.mutateAsync({ provider, key: candidate });
      setRes({ ok: r.ok, message: r.message });
      if (r.ok && candidate) {
        setVal("");
        setReveal(false);
      }
      return r.ok;
    } catch (e) {
      setRes({ ok: false, message: e instanceof ApiError ? e.message : t("wizard.testFailed") });
      return false;
    }
  };

  const proceed = async () => {
    if (candidate && !(await run())) return;
    onContinue();
  };

  const isConnected = configured === true;
  const canContinue = isConnected || !!candidate;

  return (
    <div>
      <h1 style={{ fontSize: 21, fontWeight: 700, letterSpacing: "-0.02em" }}>{t(`wizard.${provider}.title`)}</h1>
      <p style={{ fontSize: 13.5, color: "var(--text-secondary)", marginTop: 6, marginBottom: 24, lineHeight: 1.5 }}>
        {t(`wizard.${provider}.body`)}
      </p>

      <div style={{ marginBottom: 18 }}>
        <label
          htmlFor={`wizard-key-${provider}`}
          style={{ display: "flex", alignItems: "center", fontSize: 12.5, fontWeight: 600, marginBottom: 7, color: "var(--text-secondary)" }}
        >
          {provider === "github" ? t("wizard.github.keyLabel") : t("wizard.keyLabel")}
          <a
            href={KEY_LINKS[provider]}
            target="_blank"
            rel="noreferrer"
            style={{ marginLeft: "auto", fontSize: 12, color: "var(--accent-text)", display: "inline-flex", alignItems: "center", gap: 3 }}
          >
            {t(`wizard.${provider}.link`)}
            <Icon.ArrowRight size={11} />
          </a>
        </label>
        <TextInput
          id={`wizard-key-${provider}`}
          value={val}
          onChange={setVal}
          mono
          type={reveal ? "text" : "password"}
          autoComplete="off"
          placeholder={isConnected ? t("wizard.placeholderConnected") : t("wizard.placeholder")}
          onKeyDown={(e) => {
            if (e.key === "Enter" && canContinue && !test.isPending) void proceed();
          }}
          suffix={
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button
                type="button"
                aria-label={reveal ? t("wizard.hide") : t("wizard.show")}
                aria-pressed={reveal}
                onClick={() => setReveal((r) => !r)}
                style={{ display: "inline-grid", placeItems: "center", padding: 0, border: 0, background: "transparent", color: "var(--text-muted)", cursor: "pointer" }}
              >
                {reveal ? <Icon.EyeOff size={14} /> : <Icon.Eye size={14} />}
              </button>
              {isConnected && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11.5, fontWeight: 600, color: "var(--ok)" }}>
                  <Icon.CheckCircle size={13} />
                  {t("wizard.connected")}
                </span>
              )}
            </div>
          }
        />
        <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 6, display: "flex", alignItems: "center", gap: 5 }}>
          <Icon.Lock size={11} />
          {t("wizard.helper")}
        </div>
      </div>

      {res && (
        <div
          role="status"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "10px 12px",
            borderRadius: 8,
            background: res.ok ? "var(--ok-bg)" : "var(--crit-bg)",
            border: `1px solid ${res.ok ? "rgba(16,185,129,0.25)" : "rgba(239,68,68,0.25)"}`,
            marginBottom: 18,
          }}
        >
          {res.ok ? (
            <Icon.CheckCircle size={16} style={{ color: "var(--ok)" }} />
          ) : (
            <Icon.XCircle size={16} style={{ color: "var(--crit)" }} />
          )}
          <span style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>{res.message}</span>
        </div>
      )}

      <div style={{ display: "flex", gap: 10, marginTop: 24 }}>
        {onBack && (
          <Button kind="ghost" size="md" onClick={onBack}>
            {t("wizard.back")}
          </Button>
        )}
        <div style={{ flex: 1 }} />
        <Button kind="secondary" size="md" onClick={() => void run()} disabled={test.isPending || (!candidate && !isConnected)}>
          {test.isPending ? t("wizard.testing") : t("wizard.testConnection")}
        </Button>
        <Button kind="primary" size="md" iconRight="ArrowRight" onClick={() => void proceed()} disabled={!canContinue || test.isPending}>
          {t("wizard.continue")}
        </Button>
      </div>
    </div>
  );
}
