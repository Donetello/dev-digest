/* PromptBlock — one labelled, collapsible prompt segment with copy + fullscreen
   actions; fullscreen opens PromptModalBody in a Modal. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Icon, Modal } from "@devdigest/ui";
import { s } from "../../styles";
import { PromptModalBody } from "../PromptModalBody";
import { estimateTokens } from "@/lib/estimate-tokens";

const miniBtnStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 4,
  borderRadius: 5,
  border: "1px solid var(--border)",
  background: "var(--bg-elevated)",
  color: "var(--text-muted)",
  cursor: "pointer",
};

/** "expand / collapse": a real button (keyboard, aria-expanded) that looks like the old text. */
const toggleStyle: React.CSSProperties = {
  fontSize: 12,
  color: "var(--text-secondary)",
  background: "transparent",
  border: "none",
  padding: "2px 4px",
  minHeight: 24,
  cursor: "pointer",
};

export function PromptBlock({
  label,
  text,
  color,
  detail,
}: {
  label: string;
  text: string;
  color: string;
  /** Shown between the header and the text while the block is open (not part of copy or fullscreen). */
  detail?: React.ReactNode;
}) {
  const t = useTranslations("runs");
  const [open, setOpen] = React.useState(false);
  const [full, setFull] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(text || "");
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };
  return (
    <div style={s.promptRow}>
      <div onClick={() => setOpen((o) => !o)} style={s.promptHead}>
        <span style={s.promptDot(color)} />
        <span style={s.promptLabel}>{label}</span>
        <span style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8 }}>
          {/* Block size, so the cost a section (e.g. skills) adds to the prompt is visible. */}
          <span className="mono tnum" data-testid="prompt-block-tokens" style={{ fontSize: 11, color: "var(--text-muted)" }}>
            {t("trace.prompt.tokens", { count: estimateTokens(text) })}
          </span>
          <button
            type="button"
            title={t("trace.prompt.copy")}
            aria-label={t("trace.prompt.copy")}
            onClick={(e) => {
              e.stopPropagation();
              copy();
            }}
            style={miniBtnStyle}
          >
            {copied ? <Icon.Check size={12} /> : <Icon.Copy size={12} />}
          </button>
          <button
            type="button"
            title={t("trace.prompt.fullscreen")}
            aria-label={t("trace.prompt.fullscreen")}
            onClick={(e) => {
              e.stopPropagation();
              setFull(true);
            }}
            style={miniBtnStyle}
          >
            <Icon.ExternalLink size={12} />
          </button>
          <button
            type="button"
            aria-expanded={open}
            aria-label={t("trace.prompt.toggleLabel", {
              action: open ? t("trace.collapse") : t("trace.expand"),
              label,
            })}
            onClick={(e) => {
              e.stopPropagation();
              setOpen((o) => !o);
            }}
            style={toggleStyle}
          >
            {open ? t("trace.collapse") : t("trace.expand")}
          </button>
        </span>
      </div>
      {open && detail}
      {open && (
        <pre className="mono" style={s.promptPre}>
          {text || "—"}
        </pre>
      )}
      {full && (
        <Modal
          width={1200}
          title={label}
          onClose={() => setFull(false)}
          footer={
            <Button kind="secondary" size="sm" icon={copied ? "Check" : "Copy"} onClick={copy}>
              {copied ? t("drawer.copied") : t("trace.prompt.copy")}
            </Button>
          }
        >
          <PromptModalBody text={text} />
        </Modal>
      )}
    </div>
  );
}
