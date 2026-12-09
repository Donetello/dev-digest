import type React from "react";

/** Co-located styles for AgentsIndexView (design AgentsEmpty). */
export const s = {
  wrap: { flex: 1, display: "grid", placeItems: "center", padding: 40 },
  box: { textAlign: "center", maxWidth: 380 },
  icon: {
    width: 64,
    height: 64,
    borderRadius: 16,
    margin: "0 auto 18px",
    background: "var(--bg-elevated)",
    border: "1px solid var(--border)",
    display: "grid",
    placeItems: "center",
    color: "var(--accent)",
  },
  title: { fontSize: 18, fontWeight: 700 },
  body: { fontSize: 13.5, color: "var(--text-secondary)", marginTop: 8, lineHeight: 1.55 },
  actions: { display: "flex", gap: 8, justifyContent: "center", marginTop: 18 },
  pad: { padding: 28 },
} satisfies Record<string, React.CSSProperties>;
