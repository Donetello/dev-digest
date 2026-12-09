import type React from "react";

const tile: React.CSSProperties = {
  flex: 1,
  padding: "16px 18px",
  borderRadius: 10,
  border: "1px solid var(--border)",
  background: "var(--bg-elevated)",
};
const tileLabel: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 600,
  letterSpacing: 0.6,
  textTransform: "uppercase",
  color: "var(--text-muted)",
};

export const s = {
  wrap: { maxWidth: 1000 },
  tiles: { display: "flex", gap: 12, marginBottom: 16 },
  tile,
  tileLabel,
  tileValue: { fontSize: 26, fontWeight: 700, marginTop: 8 },
  unit: { fontSize: 14, fontWeight: 500, color: "var(--text-muted)" },
  panels: { display: "flex", gap: 12 },
  panel: { ...tile, padding: 16 },
  panelTitle: { ...tileLabel, display: "flex", alignItems: "center", gap: 6, marginBottom: 12 },
  empty: { fontSize: 13, color: "var(--text-muted)" },
  list: { listStyle: "none", margin: 0, padding: 0 },
  agent: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "10px 12px",
    marginBottom: 6,
    borderRadius: 7,
    border: "1px solid var(--border)",
    fontSize: 13,
  },
  agentIcon: { color: "var(--text-muted)" },
  agentName: { flex: 1, fontWeight: 600 },
  open: { fontSize: 12, color: "var(--text-secondary)" },
} satisfies Record<string, React.CSSProperties>;
