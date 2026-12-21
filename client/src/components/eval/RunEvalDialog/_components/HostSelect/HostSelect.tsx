/* HostSelect — the host agent of a skill's eval run. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { AgentListItem } from "@devdigest/shared";

export function HostSelect({
  id,
  value,
  agents,
  onChange,
}: {
  id: string;
  value: string;
  agents: readonly AgentListItem[];
  onChange: (agentId: string) => void;
}) {
  const t = useTranslations("eval");
  return (
    <div>
      <label htmlFor={id} style={{ fontSize: 13, fontWeight: 600, color: "var(--text-secondary)" }}>
        {t("runDialog.hostLabel")}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          display: "block",
          width: "100%",
          marginTop: 8,
          padding: "10px 12px",
          borderRadius: 7,
          border: "1px solid var(--border-strong)",
          background: "var(--bg-elevated)",
          color: "var(--text-primary)",
          fontSize: 14,
        }}
      >
        {agents.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
    </div>
  );
}
