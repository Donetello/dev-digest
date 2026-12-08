import type React from "react";

export const s = {
  wrap: { maxWidth: 900 },
  titleRow: { display: "flex", alignItems: "center", gap: 10 },
  title: { fontSize: 17, fontWeight: 700 },
  subtitle: { fontSize: 13, color: "var(--text-muted)", margin: "4px 0 16px" },
  list: { listStyle: "none", margin: 0, padding: 0 },
  row: {
    display: "flex",
    alignItems: "center",
    gap: 14,
    padding: "14px 16px",
    marginBottom: 8,
    borderRadius: 9,
    border: "1px solid var(--border)",
    background: "var(--bg-elevated)",
  },
  label: { fontSize: 12, padding: "3px 8px", borderRadius: 5, background: "var(--bg-hover)", color: "var(--text-secondary)" },
  labelCurrent: { background: "rgba(59,130,246,.15)", color: "var(--accent-text)" },
  info: { flex: 1, minWidth: 0 },
  note: { fontSize: 13.5, fontWeight: 600 },
  noNote: { color: "var(--text-muted)" },
  date: { fontSize: 11.5, color: "var(--text-muted)", marginTop: 3 },
  actions: { display: "flex", gap: 8 },
} satisfies Record<string, React.CSSProperties>;
