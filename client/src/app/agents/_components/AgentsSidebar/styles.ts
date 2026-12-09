import type React from "react";

/** Co-located styles for AgentsSidebar (280px column, design N1). */
export const s = {
  aside: {
    width: 280,
    flexShrink: 0,
    borderRight: "1px solid var(--border)",
    display: "flex",
    flexDirection: "column",
    background: "var(--bg-surface)",
  },
  head: { padding: "16px 14px 12px" },
  titleRow: { display: "flex", alignItems: "center", gap: 10, marginBottom: 12 },
  title: { fontSize: 18, fontWeight: 700, flex: 1 },
  visuallyHidden: {
    position: "absolute",
    width: 1,
    height: 1,
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
  },
  scroll: { flex: 1, overflow: "auto", padding: "0 12px 12px" },
  list: { listStyle: "none", margin: 0, padding: 0 },
  skeleton: { marginBottom: 8 },
  noMatch: { fontSize: 13, color: "var(--text-muted)" },
} satisfies Record<string, React.CSSProperties>;
